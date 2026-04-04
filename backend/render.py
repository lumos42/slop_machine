"""
FFmpeg render pipeline for Slop Machine.

Each track is rendered to an intermediate MP4, then all intermediates are
concatenated into the final output using the FFmpeg concat demuxer.

Animation filters are composable: a track may have multiple animations that
are chained together in the filter_complex graph.
"""

import logging
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Callable, Optional

logger = logging.getLogger(__name__)


class RenderJob:
    def __init__(
        self,
        job_id: str,
        tracks: list[dict],
        transition: dict,
        output_config: dict,
        output_path: Path,
        base_dir: Path,
        dry_run: bool = False,
        progress_callback: Optional[Callable[[float], None]] = None,
        preview_duration: Optional[int] = None,
    ):
        self.job_id = job_id
        self.tracks = tracks
        self.transition = transition
        self.output_config = output_config
        self.output_path = Path(output_path)
        self.base_dir = Path(base_dir)
        self.dry_run = dry_run
        self.progress_cb = progress_callback or (lambda p: None)
        self.preview_duration = preview_duration

        w, h = output_config.get("resolution", "1920x1080").split("x")
        self.width = int(w)
        self.height = int(h)
        self.fps = output_config.get("fps", 30)
        self.assets_dir = self.base_dir / "assets"

    # ------------------------------------------------------------------
    # Public entry point
    # ------------------------------------------------------------------

    def run(self):
        total = len(self.tracks)
        # Budget: each track gets 1 slot, concat gets 1 slot → total+1 slots.
        # This means progress never moves backwards between phases.
        n_phases = total + 1
        intermediate_files: list[Path] = []

        logger.info("[%s] Starting render: %d track(s)", self.job_id, total)

        with tempfile.TemporaryDirectory(prefix=f"slop_{self.job_id}_") as tmp:
            tmp_path = Path(tmp)

            for idx, track in enumerate(self.tracks):
                p_start = idx / n_phases
                p_end = (idx + 1) / n_phases
                logger.info(
                    "[%s] Encoding track %d/%d  (global progress %.0f%% → %.0f%%)",
                    self.job_id, idx + 1, total, p_start * 100, p_end * 100,
                )
                out = tmp_path / f"track_{idx:03d}.mp4"
                cmd = self._build_track_command(track, out)
                self._exec(cmd, label=f"track {idx+1}/{total}", progress_start=p_start, progress_end=p_end)
                intermediate_files.append(out)
                self.progress_cb(p_end)
                logger.info("[%s] Track %d/%d encoded (%.0f%%)", self.job_id, idx + 1, total, p_end * 100)

            # Handle transitions / silence between tracks
            if len(intermediate_files) > 1:
                logger.info("[%s] Applying transitions…", self.job_id)
                processed = self._apply_transitions(intermediate_files, tmp_path)
            else:
                processed = intermediate_files

            concat_list = tmp_path / "concat_list.txt"
            with open(concat_list, "w") as f:
                for p in processed:
                    f.write(f"file '{p}'\n")

            concat_cmd = [
                "ffmpeg", "-y",
                "-f", "concat",
                "-safe", "0",
                "-i", str(concat_list),
                # Stream-copy: intermediates are already H.264/AAC at target
                # quality — re-encoding here would just waste time with no
                # quality benefit.  +faststart rewrites the moov atom in-place
                # without a full decode/encode cycle.
                "-c", "copy",
                "-movflags", "+faststart",
                str(self.output_path),
            ]
            concat_start = total / n_phases
            logger.info(
                "[%s] Final concat pass (global progress %.0f%% → 100%%)",
                self.job_id, concat_start * 100,
            )
            self._exec(concat_cmd, label="concat", progress_start=concat_start, progress_end=1.0)
            self.progress_cb(1.0)
            logger.info("[%s] Render complete → %s", self.job_id, self.output_path)

    # ------------------------------------------------------------------
    # Per-track command builder
    # ------------------------------------------------------------------

    def _build_track_command(self, track: dict, output: Path) -> list[str]:
        audio_path = self.base_dir / track["audio"]
        image_path = self.base_dir / track["image"]
        animations: list[str] = track.get("animation", ["none"])
        overlay_path_str = track.get("overlay_path")

        # Normalise: remove "none" when other animations are present
        active = [a for a in animations if a != "none"] or ["none"]

        inputs = [
            "ffmpeg", "-y",
            "-loop", "1",
            "-i", str(image_path),
        ]
        if self.preview_duration:
            inputs += ["-t", str(self.preview_duration)]
        inputs += ["-i", str(audio_path)]

        # Extra video inputs: track stream indices starting from 2 (0=image, 1=audio)
        next_stream_idx = 2
        stars_index = None
        overlay_index = None

        if "twinkling_stars" in active:
            stars_webm = self.assets_dir / "stars.webm"
            if stars_webm.exists():
                inputs += ["-stream_loop", "-1", "-i", str(stars_webm)]
                stars_index = next_stream_idx
                next_stream_idx += 1
            else:
                logger.warning("stars.webm not found at %s — twinkling_stars skipped", stars_webm)
                active = [a for a in active if a != "twinkling_stars"] or ["none"]

        if "custom_overlay" in active:
            if overlay_path_str:
                overlay_file = self.base_dir / overlay_path_str
                if overlay_file.exists():
                    inputs += ["-stream_loop", "-1", "-i", str(overlay_file)]
                    overlay_index = next_stream_idx
                    next_stream_idx += 1
                else:
                    logger.warning("Overlay file not found: %s — custom_overlay skipped", overlay_file)
                    active = [a for a in active if a != "custom_overlay"] or ["none"]
            else:
                logger.warning("custom_overlay selected but no overlay_path provided — skipped")
                active = [a for a in active if a != "custom_overlay"] or ["none"]

        filter_complex, last_video, last_audio = self._build_filter_complex(
            active, stars_index=stars_index, overlay_index=overlay_index
        )

        cmd = inputs + [
            "-filter_complex", filter_complex,
            "-map", f"[{last_video}]",
            "-map", f"[{last_audio}]",
            "-c:v", "libx264",
            "-preset", "fast",
            "-tune", "stillimage",
            "-crf", "23",
            "-c:a", "aac",
            "-b:a", "192k",
            "-ar", "44100",
            "-shortest",
            "-r", str(self.fps),
            "-movflags", "+faststart",
            str(output),
        ]
        return cmd

    def _build_filter_complex(
        self,
        animations: list[str],
        stars_index: Optional[int],
        overlay_index: Optional[int] = None,
    ) -> tuple[str, str, str]:
        """
        Returns (filter_complex_string, last_video_label, last_audio_label).

        Input stream labels:
          [0:v] = background image (looped)
          [1:a] = audio track
          [2:v] = stars.webm (if present)
          [3:v] = custom overlay webm (if present, index may vary)
        """
        w, h = self.width, self.height
        parts: list[str] = []

        # Scale and pad image to target resolution
        parts.append(
            f"[0:v]scale={w}:{h}:force_original_aspect_ratio=increase,"
            f"crop={w}:{h},setsar=1[base_v]"
        )
        cur_v = "base_v"
        cur_a = "1:a"

        anim_idx = 0

        for anim in animations:
            next_v = f"v{anim_idx}"
            next_a = f"a{anim_idx}"

            if anim == "none":
                # Passthrough — don't emit null/anull; just keep current labels
                # so the final out_v/out_a rename below handles it cleanly.
                continue

            elif anim == "audio_visualizer":
                wave_label = f"waves{anim_idx}"
                parts.append(
                    f"[{cur_a}]showwaves=s={w}x200:mode=cline:colors=white[{wave_label}]"
                )
                parts.append(
                    f"[{cur_v}][{wave_label}]overlay=x=0:y=H-h-40[{next_v}]"
                )
                parts.append(f"[{cur_a}]anull[{next_a}]")

            elif anim == "spectrum":
                spec_label = f"spec{anim_idx}"
                parts.append(
                    f"[{cur_a}]showspectrum=s={w}x300:color=intensity[{spec_label}]"
                )
                parts.append(
                    f"[{cur_v}][{spec_label}]overlay=x=0:y=H-h[{next_v}]"
                )
                parts.append(f"[{cur_a}]anull[{next_a}]")

            elif anim == "ken_burns":
                # DO NOT use zoompan here.
                #
                # zoompan pre-allocates a ring-buffer of `d` frames before it
                # produces any output.  With d=fps*9999 (≈300k frames) at
                # 1920×1080 that is ~878 GB of frame memory — the system OOMs
                # after ~15 GB and FFmpeg is killed without finishing the track.
                #
                # Instead we use crop+scale with FFmpeg's `t` (seconds) variable.
                # The crop filter evaluates its size/position expressions once per
                # frame with no look-ahead, so memory stays at O(1) per frame.
                #
                # Zoom model (matches the original per-frame rate of 0.0005):
                #   zoom(t) = min(1 + fps*0.0005 * t, 1.2)
                #   crop_w  = iw / zoom(t)   (centred)
                #   crop_h  = ih / zoom(t)
                # Then scale the cropped region back to the target resolution.
                zoom_rate = round(self.fps * 0.0005, 6)  # zoom units per second
                zexpr = f"min(1+{zoom_rate}*t\\,1.2)"
                parts.append(
                    f"[{cur_v}]fps={self.fps},"
                    f"crop=w='iw/{zexpr}':h='ih/{zexpr}':"
                    f"x='(iw-iw/{zexpr})/2':y='(ih-ih/{zexpr})/2':"
                    f"eval=frame,"
                    f"scale={w}:{h}[{next_v}]"
                )
                parts.append(f"[{cur_a}]anull[{next_a}]")

            elif anim == "twinkling_stars" and stars_index is not None:
                parts.append(
                    f"[{stars_index}:v]scale={w}:{h}[stars_scaled{anim_idx}]"
                )
                parts.append(
                    f"[{cur_v}][stars_scaled{anim_idx}]overlay=shortest=1[{next_v}]"
                )
                parts.append(f"[{cur_a}]anull[{next_a}]")

            elif anim == "vignette_pulse":
                # Brightness pulse: use geq to apply a cosine-based vignette
                # that oscillates slowly. True audio-sync requires astats which
                # dramatically complicates the graph; we do a time-based pulse
                # as a reasonable approximation.
                parts.append(
                    f"[{cur_v}]geq="
                    f"r='r(X,Y)*(0.85+0.15*sin(2*PI*t/2))':"
                    f"g='g(X,Y)*(0.85+0.15*sin(2*PI*t/2))':"
                    f"b='b(X,Y)*(0.85+0.15*sin(2*PI*t/2))'[{next_v}]"
                )
                parts.append(f"[{cur_a}]anull[{next_a}]")

            elif anim == "showcqt":
                # Constant-Q Transform frequency analyser: piano-keyboard style
                # bar chart + spectrogram strip at the bottom.
                cqt_label = f"cqt{anim_idx}"
                parts.append(
                    f"[{cur_a}]showcqt=s={w}x250:count=6:bar_g=2:sono_g=18:tc=0.33[{cqt_label}]"
                )
                parts.append(
                    f"[{cur_v}][{cqt_label}]overlay=x=0:y=H-h[{next_v}]"
                )
                parts.append(f"[{cur_a}]anull[{next_a}]")

            elif anim == "avectorscope":
                # Lissajous / vectorscope: stereo phase diagram in the bottom-right corner.
                vec_label = f"vec{anim_idx}"
                parts.append(
                    f"[{cur_a}]avectorscope=s=280x280:draw=line:scale=log:zoom=1.5[{vec_label}]"
                )
                parts.append(
                    f"[{cur_v}][{vec_label}]overlay=x=W-w-30:y=H-h-30[{next_v}]"
                )
                parts.append(f"[{cur_a}]anull[{next_a}]")

            elif anim == "showfreqs":
                # Frequency bar chart with log amplitude and log frequency scale,
                # coloured in violet tones to match the app palette.
                freq_label = f"freq{anim_idx}"
                parts.append(
                    f"[{cur_a}]showfreqs=s={w}x200:mode=bar:ascale=log:"
                    f"fscale=log:colors=blueviolet|violet:cmode=combined[{freq_label}]"
                )
                parts.append(
                    f"[{cur_v}][{freq_label}]overlay=x=0:y=H-h[{next_v}]"
                )
                parts.append(f"[{cur_a}]anull[{next_a}]")

            elif anim == "custom_overlay" and overlay_index is not None:
                # User-supplied WebM overlay blended with screen mode so that
                # black pixels become transparent (works for dark-bg VJ loops).
                ov_label = f"ov{anim_idx}"
                parts.append(
                    f"[{overlay_index}:v]scale={w}:{h}[{ov_label}_scaled]"
                )
                parts.append(
                    f"[{cur_v}][{ov_label}_scaled]blend=all_mode=screen:all_opacity=0.85[{next_v}]"
                )
                parts.append(f"[{cur_a}]anull[{next_a}]")

            else:
                # Unknown animation — pass through
                parts.append(f"[{cur_v}]null[{next_v}]")
                parts.append(f"[{cur_a}]anull[{next_a}]")

            cur_v = next_v
            cur_a = next_a
            anim_idx += 1

        # Final output labels expected by -map.
        # When no animations ran, base_v is still the last video label — rename
        # it directly in the scale filter so we avoid an extra null passthrough.
        # For all other cases append a single null/anull to produce the required
        # [out_v]/[out_a] labels.
        if cur_v == "base_v":
            parts[-1] = parts[-1].replace("[base_v]", "[out_v]")
        else:
            parts.append(f"[{cur_v}]null[out_v]")

        if cur_a == "1:a":
            parts.append("[1:a]anull[out_a]")
        else:
            parts.append(f"[{cur_a}]anull[out_a]")

        return ";".join(parts), "out_v", "out_a"

    # ------------------------------------------------------------------
    # Transitions
    # ------------------------------------------------------------------

    def _apply_transitions(
        self, intermediates: list[Path], tmp: Path
    ) -> list[Path]:
        """
        Insert silence/black segments between tracks, or apply xfade.
        Returns the ordered list of paths to concatenate.
        """
        transition_type = self.transition.get("type", "fade")
        silence_secs = float(self.transition.get("silence_seconds", 0.0))

        if transition_type == "none" and silence_secs == 0:
            return intermediates

        result: list[Path] = []
        for i, track_file in enumerate(intermediates):
            result.append(track_file)
            if i < len(intermediates) - 1 and silence_secs > 0:
                gap = tmp / f"gap_{i:03d}.mp4"
                gap_cmd = self._build_silence_segment(silence_secs, gap)
                # Gap segments are very short; skip progress updates to avoid
                # any backwards jump in the global bar.
                self._exec(gap_cmd, label=f"gap {i}", report_progress=False)
                result.append(gap)

        return result

    def _build_silence_segment(self, duration: float, output: Path) -> list[str]:
        w, h = self.width, self.height
        return [
            "ffmpeg", "-y",
            "-f", "lavfi",
            "-i", f"color=black:s={w}x{h}:r={self.fps}",
            "-f", "lavfi",
            "-i", f"anullsrc=channel_layout=stereo:sample_rate=44100",
            "-t", str(duration),
            "-c:v", "libx264",
            "-preset", "ultrafast",
            "-c:a", "aac",
            "-shortest",
            str(output),
        ]

    # ------------------------------------------------------------------
    # Execution helper
    # ------------------------------------------------------------------

    def _exec(
        self,
        cmd: list[str],
        label: str = "",
        progress_start: float = 0.0,
        progress_end: float = 1.0,
        report_progress: bool = True,
    ):
        cmd_str = " ".join(cmd)
        logger.info("[%s] Running [%s]: %s", self.job_id, label, cmd_str)

        if self.dry_run:
            print(f"[DRY RUN] {label}: {cmd_str}")
            return

        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
        )

        # FFmpeg prints Duration: once per input stream (e.g. image, audio).
        # The image-loop input has a near-zero duration (~0.04 s) which would
        # make every progress update snap to 99% immediately.  We keep the
        # MAXIMUM duration seen so we always use the audio stream's length.
        duration_secs: Optional[float] = None
        time_pattern = re.compile(r"time=(\d+):(\d+):([\d.]+)")
        dur_pattern = re.compile(r"Duration:\s*(\d+):(\d+):([\d.]+)")

        for line in proc.stderr:  # type: ignore[union-attr]
            logger.debug("[%s][%s] ffmpeg: %s", self.job_id, label, line.rstrip())

            # Always update to the largest Duration seen across all inputs
            m = dur_pattern.search(line)
            if m:
                h, mn, s = m.groups()
                parsed = int(h) * 3600 + int(mn) * 60 + float(s)
                if duration_secs is None or parsed > duration_secs:
                    duration_secs = parsed
                    logger.debug(
                        "[%s][%s] Duration updated to %.2f s",
                        self.job_id, label, duration_secs,
                    )

            if report_progress:
                m = time_pattern.search(line)
                if m and duration_secs:
                    h, mn, s = m.groups()
                    cur = int(h) * 3600 + int(mn) * 60 + float(s)
                    # Scale the local FFmpeg ratio into [progress_start, progress_end]
                    # so global progress never moves backwards between phases.
                    local = min(cur / duration_secs, 0.99)
                    global_progress = progress_start + (progress_end - progress_start) * local
                    self.progress_cb(global_progress)

        proc.wait()
        logger.info(
            "[%s][%s] FFmpeg exited with code %d", self.job_id, label, proc.returncode
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f"FFmpeg failed (exit {proc.returncode}) during: {label}"
            )
