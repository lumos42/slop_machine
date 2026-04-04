**Project: Slop Machine**

Build a web application for creating batch music videos. The tool takes 10–15 audio tracks, each paired with a background image and an animation preset, and renders them into a single concatenated video file.

---

**Tech Stack**

- **Frontend:** React + Tailwind CSS
- **Backend:** Python + FastAPI
- **Render engine:** FFmpeg (called via subprocess from the backend)
- **Audio preview:** Web Audio API (browser-side)

---

**Core Workflow (4 steps, wizard-style UI)**

**Step 0 — Select Project**
- Page lists existing projects with their title and main thumbnail
- Create a new video project or choose an existing project

**Step 1 — Upload Audio Tracks**
- Drag-and-drop zone accepting MP3/WAV/FLAC files
- Each uploaded file becomes a "track card" showing filename and detected duration (via ffprobe)
- Tracks are stored in `{project_id}/uploads/audio/`

**Step 2 — Arrange & Preview**
- Drag-to-reorder list of track cards
- Each card has a Play/Pause button using the Web Audio API for live browser playback
- Show total combined duration at the bottom

**Step 3 — Assign Image Per Track**
- Each track card expands to show an image upload zone
- Accept JPG/PNG, preview thumbnail inline
- Images stored in `{project_id}/uploads/images/`

**Step 4 — Set Animation Per Track**
- Each track card has an animation dropdown with these options. Multiple animations can also be selected:
  - `none` — static background only
  - `audio_visualizer` — FFmpeg `showwaves` filter overlaid at bottom
  - `spectrum` — FFmpeg `showspectrum` filter overlaid
  - `twinkling_stars` — overlay a pre-rendered transparent particle WebM loop
  - `ken_burns` — slow zoom/pan effect on the background image using FFmpeg `zoompan`
  - `vignette_pulse` — subtle brightness pulse synced to audio peaks

**Step 4 — Set Transition Animation**
- Choose an animation to transition from one track to the next.
- An option to select silence of x seconds between 2 tracks.
---

**Backend API Endpoints**

```
POST /upload/audio         → save audio file, return {id, filename, duration}
POST /upload/image/{id}    → save image for track id
POST /render               → accepts ordered list of track configs, starts render job
GET  /render/status/{job}  → returns {status, progress, output_url}
GET  /download/{job}       → streams the final video file
```

**Track config schema (sent to /render):**
```json
{
  "tracks": [
    {
      "id": "track_1",
      "audio": "uploads/audio/song1.mp3",
      "image": "uploads/images/img1.jpg",
      "animation": "audio_visualizer"
    }
  ],
  "output": {
    "resolution": "1920x1080",
    "fps": 30,
    "format": "mp4"
  }
}
```

---

**FFmpeg Render Pipeline**

For each track, generate an intermediate video:

- **Base:** loop the background image for the duration of the audio (`-loop 1 -i image.jpg -i audio.mp3 -shortest`)
- **audio_visualizer:** apply `showwaves=s=1920x200:mode=cline:colors=white` and overlay at `y=H-h-40`
- **spectrum:** apply `showspectrum=s=1920x300` and overlay at bottom
- **ken_burns:** apply `zoompan=z='min(zoom+0.0005,1.2)':d=duration*fps:s=1920x1080`
- **twinkling_stars:** overlay a looping transparent WebM from `/assets/stars.webm`
- **vignette_pulse:** use `geq` filter to modulate brightness based on audio volume via `astats`

After all per-track videos are rendered, concatenate using FFmpeg `concat` demuxer into a single final MP4.

Run render jobs async using a background task queue (FastAPI `BackgroundTasks` or Celery). Stream render progress by parsing FFmpeg stderr `time=` output.

---

**Frontend UI Details**

- Stepper component at top showing steps 1–4 + Render
- Track cards are the central UI element — they evolve across steps (audio only → + image → + animation → + status)
- Render button triggers POST /render and opens a progress modal with a progress bar (polling /render/status every 2s)
- On completion, show a Download button

---

**File Structure**
```
/frontend          React app
/backend
  main.py          FastAPI app
  render.py        FFmpeg subprocess logic
  jobs.py          Job tracking (in-memory dict or Redis)
/uploads
  /audio
  /images
/assets
  stars.webm       Pre-rendered transparent particle loop
/output            Final rendered videos
```

---

**Constraints & Notes**

- FFmpeg must be installed on the host system; check on startup and return a clear error if missing
- All uploads are local for now, no S3/cloud
- Keep render logic in `render.py` cleanly separated from API routes
- Add a `dry_run` mode that logs the FFmpeg commands without executing them, for testing
- Video output should be H.264 + AAC in MP4 container for maximum compatibility
- The `stars.webm` asset should be documented — include a note on how to generate it with FFmpeg if it doesn't exist