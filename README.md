# Slop Machine

A batch music video renderer. Upload 10–15 audio tracks, pair each with a background image and animation preset, then render them into a single concatenated MP4.

## Prerequisites

- [FFmpeg](https://ffmpeg.org/download.html) ≥ 6.0 (must include `ffprobe`) — must be on your `PATH`
- Python ≥ 3.11
- Node.js ≥ 18

Verify FFmpeg is available:
```bash
ffmpeg -version
ffprobe -version
```

---

## Setup

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

The API will be available at `http://localhost:8000`.  
Interactive docs: `http://localhost:8000/docs`

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Generating `assets/stars.webm`

The **Twinkling Stars** animation requires a pre-rendered transparent particle loop at `assets/stars.webm`. Generate it with:

```bash
ffmpeg -f lavfi \
  -i "color=black:s=1920x1080,geq=r=0:g=0:b=0:a='255*gt(random(1)*1000,995)'" \
  -t 10 \
  -c:v libvpx-vp9 \
  -pix_fmt yuva420p \
  assets/stars.webm
```

This creates a 10-second 1920×1080 transparent WebM with random white pixel "stars" that flicker each frame. If the file is absent, the twinkling stars animation is silently skipped during render.

---

## File Structure

```
/frontend          React + Tailwind app (Vite)
/backend
  main.py          FastAPI routes + startup checks
  render.py        FFmpeg subprocess logic (RenderJob)
  jobs.py          In-memory job tracking (JobStore)
  requirements.txt
/uploads
  /audio           Uploaded audio files
  /images          Uploaded background images
/assets
  stars.webm       Transparent particle loop (generate via command above)
/output            Final rendered MP4 files
/projects          Project metadata (JSON)
```

---

## API Reference

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/projects` | Create a new project |
| `GET` | `/projects` | List all projects |
| `GET` | `/projects/{id}` | Get project details |
| `POST` | `/upload/audio` | Upload audio track (returns `{id, filename, duration}`) |
| `POST` | `/upload/image/{track_id}` | Upload background image for a track |
| `POST` | `/render` | Start render job (returns `{job_id}`) |
| `GET` | `/render/status/{job_id}` | Poll render progress |
| `GET` | `/download/{job_id}` | Download the final MP4 |

### Render payload

```json
{
  "project_id": "optional-uuid",
  "tracks": [
    {
      "id": "track-uuid",
      "audio": "uploads/audio/song.mp3",
      "image": "uploads/images/img.jpg",
      "animation": ["audio_visualizer", "ken_burns"]
    }
  ],
  "transition": {
    "type": "fade",
    "silence_seconds": 1.0
  },
  "output": {
    "resolution": "1920x1080",
    "fps": 30,
    "format": "mp4"
  },
  "dry_run": false
}
```

### Available animations (combinable)

| ID | Effect |
|----|--------|
| `none` | Static background only |
| `audio_visualizer` | FFmpeg `showwaves` waveform overlay at bottom |
| `showcqt` | Piano-keyboard CQT frequency analyser strip at bottom |
| `showfreqs` | Log-scale violet frequency bar chart at bottom |
| `avectorscope` | Stereo Lissajous/vectorscope in bottom-right corner |
| `spectrum` | FFmpeg `showspectrum` intensity overlay at bottom |
| `ken_burns` | Slow zoom/pan via crop+scale |
| `twinkling_stars` | Transparent star particle loop overlay (requires `assets/stars.webm`) |
| `vignette_pulse` | Brightness pulse via `geq` filter |
| `custom_overlay` | User-uploaded `.webm` loop blended with screen mode (dark-bg VJ loops) |

#### Custom overlay

When using `custom_overlay`, upload your `.webm` file first:

```
POST /upload/overlay/{track_id}   (multipart, field: file)
→ { track_id, filename, path }
```

Then include `overlay_path` in the track config:

```json
{
  "id": "track-uuid",
  "audio": "uploads/audio/song.mp3",
  "image": "uploads/images/img.jpg",
  "animation": ["custom_overlay", "ken_burns"],
  "overlay_path": "uploads/overlays/track-uuid.webm"
}
```

The overlay is composited with **screen blend** at 85% opacity — black pixels become transparent, which works perfectly for dark-background VJ loops downloaded from sites like Videezy or Pixabay.

### Animation preview

Generate a 5-second, 960×540 preview for a single track before committing to a full render:

```
POST /preview
{ "audio": "uploads/audio/song.mp3", "image": "uploads/images/img.jpg",
  "animation": ["showcqt", "ken_burns"], "overlay_path": null }
→ { "preview_id": "uuid" }

GET /preview/status/{preview_id}
→ { "status": "running|done|error", "url": "/previews/{preview_id}.mp4" }
```

Preview files are served from `/previews/` and are not cleaned up automatically.

### Transition types

`none` (cut), `fade`, `wipeleft`, `wiperight`, `slideleft`, `slideright`, `circleclose`

---

## Dry Run Mode

Set `"dry_run": true` in the render payload to log all FFmpeg commands to stdout without executing them. Useful for debugging filter graphs.

---

## Output

All renders produce **H.264 video + AAC audio in an MP4 container** at the specified resolution/FPS, optimised for streaming (`-movflags +faststart`).
