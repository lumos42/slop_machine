import { useEffect, useRef, useState } from "react";
import { api } from "./api/client";
import Stepper from "./components/Stepper";
import ProjectSelector from "./components/ProjectSelector";
import UploadZone from "./components/UploadZone";
import TrackList from "./components/TrackList";
import TransitionPicker from "./components/TransitionPicker";
import RenderModal from "./components/RenderModal";

// step indices
const STEP_PROJECTS = 0;
const STEP_UPLOAD = 1;
const STEP_ARRANGE = 2;
const STEP_IMAGES = 3;
const STEP_ANIMATE = 4;
const STEP_RENDER = 5;

export default function App() {
  const [step, setStep] = useState(STEP_PROJECTS);
  const [project, setProject] = useState(null);
  const [tracks, setTracks] = useState([]);
  const [transition, setTransition] = useState({ type: "fade", silence_seconds: 0 });
  const [jobId, setJobId] = useState(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState(null);

  // Track the last project id we've already initialised from, so we skip
  // writing back the data we just loaded on the first render after selection.
  const loadedProjectIdRef = useRef(null);

  useEffect(() => {
    if (!project) return;
    // First time we see this project: record the id and bail — don't overwrite
    // the freshly-loaded tracks with whatever is already in state.
    if (loadedProjectIdRef.current !== project.id) {
      loadedProjectIdRef.current = project.id;
      return;
    }
    api.updateProject(project.id, { tracks }).catch((e) => {
      console.error("[draft] Failed to save project:", e);
    });
  }, [project, tracks]);

  // --- Handlers ---

  function handleProjectSelect(p) {
    setProject(p);
    setTracks(p.tracks || []);
    setStep(STEP_UPLOAD);
  }

  function handleTracksAdded(newTracks) {
    setTracks((prev) => [
      ...prev,
      ...newTracks.map((t) => ({
        ...t,
        animation: ["none"],
        imagePath: null,
        imageFilename: null,
      })),
    ]);
  }

  function handleReorder(reordered) {
    setTracks(reordered);
  }

  function handleUpdate(trackId, patch) {
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, ...patch } : t))
    );
  }

  function handleRemove(trackId) {
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
  }

  async function handleRender() {
    setRenderError(null);
    setRendering(true);
    try {
      const payload = {
        project_id: project?.id,
        tracks: tracks.map((t) => ({
          id: t.id,
          audio: t.path,
          image: t.imagePath || "",
          animation: t.animation || ["none"],
          overlay_path: t.overlayPath || null,
        })),
        transition,
        output: { resolution: "1920x1080", fps: 30, format: "mp4" },
      };
      const { job_id } = await api.startRender(payload);
      setJobId(job_id);
      setStep(STEP_RENDER);
    } catch (e) {
      setRenderError(e.message);
    } finally {
      setRendering(false);
    }
  }

  function handleRenderClose() {
    setJobId(null);
    setStep(STEP_ANIMATE);
  }

  // --- Validation for step progression ---

  const canProceedFromUpload = tracks.length > 0;
  const canProceedFromImages = tracks.every((t) => t.imagePath);
  const canRender =
    tracks.length > 0 && tracks.every((t) => t.imagePath);

  // --- Render UI ---

  if (step === STEP_PROJECTS) {
    return <ProjectSelector onSelect={handleProjectSelect} />;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-40">
        <div className="bg-gray-950 border-b border-gray-800 px-6 py-3 flex items-center gap-4">
          <button
            onClick={() => setStep(STEP_PROJECTS)}
            className="text-gray-500 hover:text-gray-300 transition-colors text-sm"
          >
            ← Projects
          </button>
          <span className="text-gray-600">/</span>
          <span className="text-gray-300 font-medium truncate">{project?.title}</span>
        </div>
        <Stepper currentStep={step} />
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-8">
        {/* Step 1 — Upload */}
        {step === STEP_UPLOAD && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-white mb-1">Upload Audio Tracks</h2>
              <p className="text-gray-500 text-sm">Add up to 15 tracks. Each will become a segment in the final video.</p>
            </div>
            <UploadZone onTracksAdded={handleTracksAdded} />
            {tracks.length > 0 && (
              <div className="space-y-3">
                <div className="text-sm font-medium text-gray-400">{tracks.length} tracks uploaded</div>
                <TrackList
                  tracks={tracks}
                  step={step}
                  onReorder={handleReorder}
                  onUpdate={handleUpdate}
                  onRemove={handleRemove}
                />
              </div>
            )}
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setStep(STEP_ARRANGE)}
                disabled={!canProceedFromUpload}
                className="bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium px-6 py-2.5 rounded-xl transition-colors"
              >
                Next: Arrange →
              </button>
            </div>
          </div>
        )}

        {/* Step 2 — Arrange */}
        {step === STEP_ARRANGE && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-white mb-1">Arrange & Preview</h2>
              <p className="text-gray-500 text-sm">Drag tracks to reorder. Use Play to preview audio.</p>
            </div>
            <TrackList
              tracks={tracks}
              step={step}
              onReorder={handleReorder}
              onUpdate={handleUpdate}
              onRemove={handleRemove}
            />
            <div className="flex justify-between pt-2">
              <button
                onClick={() => setStep(STEP_UPLOAD)}
                className="text-gray-400 hover:text-gray-300 font-medium px-4 py-2.5 rounded-xl transition-colors"
              >
                ← Back
              </button>
              <button
                onClick={() => setStep(STEP_IMAGES)}
                disabled={!canProceedFromUpload}
                className="bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium px-6 py-2.5 rounded-xl transition-colors"
              >
                Next: Images →
              </button>
            </div>
          </div>
        )}

        {/* Step 3 — Images */}
        {step === STEP_IMAGES && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-white mb-1">Assign Background Images</h2>
              <p className="text-gray-500 text-sm">Upload a JPG or PNG for each track.</p>
            </div>
            <TrackList
              tracks={tracks}
              step={step}
              onReorder={handleReorder}
              onUpdate={handleUpdate}
              onRemove={handleRemove}
            />
            {!canProceedFromImages && (
              <div className="text-sm text-amber-400 bg-amber-900/20 border border-amber-800 rounded-lg px-4 py-2">
                All tracks need a background image before continuing.
              </div>
            )}
            <div className="flex justify-between pt-2">
              <button
                onClick={() => setStep(STEP_ARRANGE)}
                className="text-gray-400 hover:text-gray-300 font-medium px-4 py-2.5 rounded-xl transition-colors"
              >
                ← Back
              </button>
              <button
                onClick={() => setStep(STEP_ANIMATE)}
                disabled={!canProceedFromImages}
                className="bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium px-6 py-2.5 rounded-xl transition-colors"
              >
                Next: Animations →
              </button>
            </div>
          </div>
        )}

        {/* Step 4 — Animations */}
        {step === STEP_ANIMATE && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-white mb-1">Set Animations</h2>
              <p className="text-gray-500 text-sm">Pick animation effects per track and configure transitions between them.</p>
            </div>
            <TrackList
              tracks={tracks}
              step={step}
              onReorder={handleReorder}
              onUpdate={handleUpdate}
              onRemove={handleRemove}
            />
            <TransitionPicker value={transition} onChange={setTransition} />
            {renderError && (
              <div className="bg-red-900/40 border border-red-700 rounded-lg px-4 py-3 text-red-300 text-sm">
                {renderError}
              </div>
            )}
            <div className="flex justify-between pt-2">
              <button
                onClick={() => setStep(STEP_IMAGES)}
                className="text-gray-400 hover:text-gray-300 font-medium px-4 py-2.5 rounded-xl transition-colors"
              >
                ← Back
              </button>
              <button
                onClick={handleRender}
                disabled={!canRender || rendering}
                className="bg-green-600 hover:bg-green-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold px-8 py-2.5 rounded-xl transition-colors"
              >
                {rendering ? "Starting…" : "🎬 Render Video"}
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Render modal */}
      {jobId && (
        <RenderModal jobId={jobId} onClose={handleRenderClose} />
      )}
    </div>
  );
}
