import { useCallback, useEffect, useRef, useState } from "react";
import { getApiBase } from "../apiBase";

const BASE = getApiBase();

/**
 * Provides play/pause control for a single audio URL using the Web Audio API.
 * Falls back gracefully if the browser does not support it.
 */
export function useAudioPlayer(audioPath) {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef(null);

  const url = audioPath ? `${BASE}/${audioPath}` : null;

  // Release the current Audio element whenever the URL changes (or on unmount).
  // Setting src="" before nulling is critical: it tells the browser to discard
  // the decoded PCM buffer immediately rather than waiting for GC.  For large
  // lossless files (FLAC/WAV) a single buffered track can be several GB.
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";   // release media buffer
        audioRef.current.load();     // abort any in-flight network request
        audioRef.current = null;
        setPlaying(false);
      }
    };
  }, [url]);

  const toggle = useCallback(() => {
    if (!url) return;

    if (!audioRef.current) {
      // preload="none" prevents Chrome from buffering the entire file the
      // moment the Audio object is constructed — we only want data on play().
      const audio = new Audio();
      audio.preload = "none";
      audio.src = url;
      audio.onended = () => setPlaying(false);
      audioRef.current = audio;
    }

    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      audioRef.current.play().catch(() => setPlaying(false));
      setPlaying(true);
    }
  }, [url, playing]);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setPlaying(false);
    }
  }, []);

  return { playing, toggle, stop };
}
