import json
import os
import shutil
import subprocess
import uuid
from pathlib import Path
from typing import Optional

import aiofiles
from fastapi import BackgroundTasks, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from jobs import job_store
from render import RenderJob

BASE_DIR = Path(__file__).parent.parent
UPLOADS_DIR = BASE_DIR / "uploads"
AUDIO_DIR = UPLOADS_DIR / "audio"
IMAGES_DIR = UPLOADS_DIR / "images"
OVERLAYS_DIR = UPLOADS_DIR / "overlays"
OUTPUT_DIR = BASE_DIR / "output"
PREVIEWS_DIR = OUTPUT_DIR / "previews"
PROJECTS_DIR = BASE_DIR / "projects"

for d in (AUDIO_DIR, IMAGES_DIR, OVERLAYS_DIR, OUTPUT_DIR, PREVIEWS_DIR, PROJECTS_DIR):
    d.mkdir(parents=True, exist_ok=True)

# In-memory store for short-lived preview jobs (not persisted across restarts)
_preview_store: dict[str, dict] = {}

app = FastAPI(title="Slop Machine", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/output", StaticFiles(directory=str(OUTPUT_DIR)), name="output")
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")
app.mount("/previews", StaticFiles(directory=str(PREVIEWS_DIR)), name="previews")


@app.on_event("startup")
def check_ffmpeg():
    if not shutil.which("ffmpeg"):
        raise RuntimeError(
            "FFmpeg not found on PATH. Install FFmpeg before starting the server."
        )
    if not shutil.which("ffprobe"):
        raise RuntimeError(
            "ffprobe not found on PATH. Install FFmpeg (includes ffprobe) before starting the server."
        )


# ---------------------------------------------------------------------------
# Projects
# ---------------------------------------------------------------------------


class ProjectCreate(BaseModel):
    title: str


@app.post("/projects")
def create_project(body: ProjectCreate):
    project_id = str(uuid.uuid4())
    project_dir = PROJECTS_DIR / project_id
    project_dir.mkdir(parents=True, exist_ok=True)
    meta = {"id": project_id, "title": body.title, "thumbnail": None, "tracks": []}
    (project_dir / "meta.json").write_text(json.dumps(meta, indent=2))
    return meta


@app.get("/projects")
def list_projects():
    projects = []
    for p in sorted(PROJECTS_DIR.iterdir()):
        meta_file = p / "meta.json"
        if meta_file.exists():
            projects.append(json.loads(meta_file.read_text()))
    return projects


@app.get("/projects/{project_id}")
def get_project(project_id: str):
    meta_file = PROJECTS_DIR / project_id / "meta.json"
    if not meta_file.exists():
        raise HTTPException(status_code=404, detail="Project not found")
    return json.loads(meta_file.read_text())


@app.put("/projects/{project_id}")
def update_project(project_id: str, body: dict):
    meta_file = PROJECTS_DIR / project_id / "meta.json"
    if not meta_file.exists():
        raise HTTPException(status_code=404, detail="Project not found")
    meta = json.loads(meta_file.read_text())
    meta.update(body)
    meta_file.write_text(json.dumps(meta, indent=2))
    return meta


# ---------------------------------------------------------------------------
# Audio upload
# ---------------------------------------------------------------------------


ALLOWED_AUDIO = {".mp3", ".wav", ".flac", ".aac", ".ogg", ".m4a"}


@app.post("/upload/audio")
async def upload_audio(file: UploadFile = File(...)):
    suffix = Path(file.filename).suffix.lower()
    if suffix not in ALLOWED_AUDIO:
        raise HTTPException(status_code=400, detail=f"Unsupported audio format: {suffix}")

    track_id = str(uuid.uuid4())
    dest = AUDIO_DIR / f"{track_id}{suffix}"

    async with aiofiles.open(dest, "wb") as f:
        content = await file.read()
        await f.write(content)

    duration = _probe_duration(dest)

    return {
        "id": track_id,
        "filename": file.filename,
        "path": f"uploads/audio/{dest.name}",
        "duration": duration,
    }


def _probe_duration(path: Path) -> float:
    result = subprocess.run(
        [
            "ffprobe",
            "-v", "quiet",
            "-print_format", "json",
            "-show_format",
            str(path),
        ],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        return 0.0
    data = json.loads(result.stdout)
    return float(data.get("format", {}).get("duration", 0))


# ---------------------------------------------------------------------------
# Image upload
# ---------------------------------------------------------------------------


ALLOWED_IMAGE = {".jpg", ".jpeg", ".png", ".webp"}


@app.post("/upload/image/{track_id}")
async def upload_image(track_id: str, file: UploadFile = File(...)):
    suffix = Path(file.filename).suffix.lower()
    if suffix not in ALLOWED_IMAGE:
        raise HTTPException(status_code=400, detail=f"Unsupported image format: {suffix}")

    dest = IMAGES_DIR / f"{track_id}{suffix}"

    async with aiofiles.open(dest, "wb") as f:
        content = await file.read()
        await f.write(content)

    return {
        "track_id": track_id,
        "filename": file.filename,
        "path": f"uploads/images/{dest.name}",
    }


# ---------------------------------------------------------------------------
# WebM overlay upload
# ---------------------------------------------------------------------------


ALLOWED_OVERLAY = {".webm"}


@app.post("/upload/overlay/{track_id}")
async def upload_overlay(track_id: str, file: UploadFile = File(...)):
    suffix = Path(file.filename).suffix.lower()
    if suffix not in ALLOWED_OVERLAY:
        raise HTTPException(status_code=400, detail="Only .webm files are accepted as overlays")

    dest = OVERLAYS_DIR / f"{track_id}{suffix}"

    async with aiofiles.open(dest, "wb") as f:
        content = await file.read()
        await f.write(content)

    return {
        "track_id": track_id,
        "filename": file.filename,
        "path": f"uploads/overlays/{dest.name}",
    }


# ---------------------------------------------------------------------------
# Render
# ---------------------------------------------------------------------------


class TrackConfig(BaseModel):
    id: str
    audio: str
    image: str
    animation: list[str] = ["none"]
    overlay_path: Optional[str] = None


class TransitionConfig(BaseModel):
    type: str = "fade"
    silence_seconds: float = 0.0


class OutputConfig(BaseModel):
    resolution: str = "1920x1080"
    fps: int = 30
    format: str = "mp4"


class RenderRequest(BaseModel):
    project_id: Optional[str] = None
    tracks: list[TrackConfig]
    transition: TransitionConfig = TransitionConfig()
    output: OutputConfig = OutputConfig()
    dry_run: bool = False


@app.post("/render")
def start_render(body: RenderRequest, background_tasks: BackgroundTasks):
    if not body.tracks:
        raise HTTPException(status_code=400, detail="No tracks provided")

    job_id = job_store.create()
    output_path = OUTPUT_DIR / f"{job_id}.mp4"

    background_tasks.add_task(
        _run_render,
        job_id=job_id,
        render_request=body,
        output_path=output_path,
    )

    return {"job_id": job_id}


def _run_render(job_id: str, render_request: RenderRequest, output_path: Path):
    job_store.update(job_id, status="running", progress=0.0)
    try:
        rj = RenderJob(
            job_id=job_id,
            tracks=[t.model_dump() for t in render_request.tracks],
            transition=render_request.transition.model_dump(),
            output_config=render_request.output.model_dump(),
            output_path=output_path,
            base_dir=BASE_DIR,
            dry_run=render_request.dry_run,
            progress_callback=lambda p: job_store.update(job_id, progress=p),
        )
        rj.run()
        job_store.update(
            job_id,
            status="done",
            progress=1.0,
            output_path=str(output_path),
        )
    except Exception as exc:
        job_store.update(job_id, status="error", error=str(exc))


@app.get("/render/status/{job_id}")
def render_status(job_id: str):
    job = job_store.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    result = dict(job)
    if job.get("status") == "done":
        result["output_url"] = f"/download/{job_id}"
    return result


# ---------------------------------------------------------------------------
# Animation preview (5-second, half-resolution render per track)
# ---------------------------------------------------------------------------


class PreviewRequest(BaseModel):
    audio: str
    image: str
    animation: list[str] = ["none"]
    overlay_path: Optional[str] = None


@app.post("/preview")
def start_preview(body: PreviewRequest, background_tasks: BackgroundTasks):
    preview_id = str(uuid.uuid4())
    _preview_store[preview_id] = {"status": "running", "output_path": None, "error": None}
    background_tasks.add_task(_run_preview, preview_id, body)
    return {"preview_id": preview_id}


def _run_preview(preview_id: str, req: PreviewRequest):
    try:
        out = PREVIEWS_DIR / f"{preview_id}.mp4"
        rj = RenderJob(
            job_id=preview_id,
            tracks=[{
                "id": preview_id,
                "audio": req.audio,
                "image": req.image,
                "animation": req.animation,
                "overlay_path": req.overlay_path,
            }],
            transition={"type": "none", "silence_seconds": 0},
            output_config={"resolution": "960x540", "fps": 24, "format": "mp4"},
            output_path=out,
            base_dir=BASE_DIR,
            preview_duration=5,
        )
        rj.run()
        _preview_store[preview_id] = {"status": "done", "output_path": str(out), "error": None}
    except Exception as exc:
        _preview_store[preview_id] = {"status": "error", "output_path": None, "error": str(exc)}


@app.get("/preview/status/{preview_id}")
def preview_status(preview_id: str):
    job = _preview_store.get(preview_id)
    if not job:
        raise HTTPException(status_code=404, detail="Preview not found")
    result = dict(job)
    if job["status"] == "done":
        result["url"] = f"/previews/{preview_id}.mp4"
    return result


@app.get("/download/{job_id}")
def download(job_id: str):
    job = job_store.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.get("status") != "done":
        raise HTTPException(status_code=400, detail="Render not complete")
    path = Path(job["output_path"])
    if not path.exists():
        raise HTTPException(status_code=404, detail="Output file not found")
    return FileResponse(
        path=str(path),
        media_type="video/mp4",
        filename=f"slop_machine_{job_id[:8]}.mp4",
    )


# ---------------------------------------------------------------------------
# Serve built React frontend (production only — skipped if dist is absent)
# ---------------------------------------------------------------------------

FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
