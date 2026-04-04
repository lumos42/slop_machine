import { useEffect, useRef, useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useAudioPlayer } from "../hooks/useAudioPlayer";
import { api } from "../api/client";
import { getApiBase } from "../apiBase";
import AnimationPicker from "./AnimationPicker";

const BASE = getApiBase();

const IMAGE_EXT = [".jpg", ".jpeg", ".png", ".webp"];

function pickImageFile(files) {
  if (!files?.length) return null;
  const f = files[0];
  const ext = "." + f.name.split(".").pop().toLowerCase();
  return IMAGE_EXT.includes(ext) ? f : null;
}

function formatDuration(secs) {
  if (!secs) return "0:00";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function TrackCard({
  track,
  index,
  step,
  onUpdate,
  onRemove,
}) {
  const imageInputRef = useRef(null);
  const overlayInputRef = useRef(null);
  const [imageDragOver, setImageDragOver] = useState(false);
  const [overlayDragOver, setOverlayDragOver] = useState(false);
  const [overlayUploading, setOverlayUploading] = useState(false);

  // Preview state
  const [previewState, setPreviewState] = useState("idle"); // idle | loading | done | error
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewError, setPreviewError] = useState(null);
  const previewPollRef = useRef(null);

  const { playing, toggle } = useAudioPlayer(track.path);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: track.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  // Clean up poll on unmount
  useEffect(() => {
    return () => clearInterval(previewPollRef.current);
  }, []);

  async function handleImageUpload(file) {
    if (!file) return;
    try {
      const result = await api.uploadImage(track.id, file);
      onUpdate(track.id, { imagePath: result.path, imageFilename: file.name });
    } catch (e) {
      console.error("Image upload failed:", e);
    }
  }

  async function handleOverlayUpload(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".webm")) {
      alert("Only .webm files are supported as overlays.");
      return;
    }
    setOverlayUploading(true);
    try {
      const result = await api.uploadOverlay(track.id, file);
      onUpdate(track.id, { overlayPath: result.path, overlayFilename: file.name });
    } catch (e) {
      console.error("Overlay upload failed:", e);
    } finally {
      setOverlayUploading(false);
    }
  }

  async function handlePreview() {
    if (!track.imagePath || !track.path) return;
    setPreviewState("loading");
    setPreviewUrl(null);
    setPreviewError(null);
    clearInterval(previewPollRef.current);

    try {
      const { preview_id } = await api.startPreview({
        audio: track.path,
        image: track.imagePath,
        animation: track.animation || ["none"],
        overlay_path: track.overlayPath || null,
      });

      previewPollRef.current = setInterval(async () => {
        try {
          const status = await api.getPreviewStatus(preview_id);
          if (status.status === "done") {
            clearInterval(previewPollRef.current);
            setPreviewUrl(api.getPreviewFileUrl(preview_id));
            setPreviewState("done");
          } else if (status.status === "error") {
            clearInterval(previewPollRef.current);
            setPreviewError(status.error || "Preview failed");
            setPreviewState("error");
          }
        } catch (e) {
          clearInterval(previewPollRef.current);
          setPreviewError(e.message);
          setPreviewState("error");
        }
      }, 2000);
    } catch (e) {
      setPreviewError(e.message);
      setPreviewState("error");
    }
  }

  function dismissPreview() {
    clearInterval(previewPollRef.current);
    setPreviewState("idle");
    setPreviewUrl(null);
    setPreviewError(null);
  }

  const hasCustomOverlay = (track.animation || []).includes("custom_overlay");

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="bg-gray-900 rounded-2xl border border-gray-800 overflow-hidden"
    >
      {/* Card header */}
      <div className="flex items-center gap-3 px-4 py-3">
        {/* Drag handle — only shown in arrange step */}
        {step >= 2 && (
          <button
            {...attributes}
            {...listeners}
            className="drag-handle text-gray-600 hover:text-gray-400 p-1 -ml-1 rounded"
            title="Drag to reorder"
          >
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
              <path d="M7 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6-12a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />
            </svg>
          </button>
        )}

        {/* Track number */}
        <span className="text-xs font-bold text-gray-600 w-5 text-center">
          {index + 1}
        </span>

        {/* Image thumbnail (shown from step 3 onward) */}
        {step >= 3 && track.imagePath && (
          <img
            src={`${BASE}/${track.imagePath}`}
            alt="thumbnail"
            className="w-8 h-8 rounded object-cover flex-shrink-0"
          />
        )}

        {/* File info */}
        <div className="flex-1 min-w-0">
          <div className="font-medium text-gray-200 truncate text-sm">
            {track.filename}
          </div>
          <div className="text-xs text-gray-500">
            {formatDuration(track.duration)}
          </div>
        </div>

        {/* Play/pause */}
        <button
          onClick={toggle}
          className="w-8 h-8 rounded-full bg-gray-800 hover:bg-gray-700 flex items-center justify-center text-gray-300 hover:text-white transition-colors flex-shrink-0"
          title={playing ? "Pause" : "Play"}
        >
          {playing ? (
            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
              <path d="M5 4h3v12H5V4zm7 0h3v12h-3V4z" />
            </svg>
          ) : (
            <svg className="w-3.5 h-3.5 ml-0.5" fill="currentColor" viewBox="0 0 20 20">
              <path d="M6.3 2.841A1.5 1.5 0 0 0 4 4.11V15.89a1.5 1.5 0 0 0 2.3 1.269l9.344-5.89a1.5 1.5 0 0 0 0-2.538L6.3 2.84z" />
            </svg>
          )}
        </button>

        {/* Remove button */}
        <button
          onClick={() => onRemove(track.id)}
          className="w-8 h-8 rounded-full hover:bg-red-900/40 flex items-center justify-center text-gray-600 hover:text-red-400 transition-colors flex-shrink-0"
          title="Remove track"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Image upload — Step 3 */}
      {step === 3 && (
        <div className="px-4 pb-4 border-t border-gray-800 pt-3">
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                imageInputRef.current?.click();
              }
            }}
            onClick={() => imageInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setImageDragOver(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              if (!e.currentTarget.contains(e.relatedTarget)) {
                setImageDragOver(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setImageDragOver(false);
              const file = pickImageFile(e.dataTransfer.files);
              if (file) handleImageUpload(file);
            }}
            className={`w-full rounded-xl border-2 border-dashed text-center cursor-pointer transition-colors select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-900 ${
              track.imagePath ? "py-3 px-3" : "py-8 px-4"
            } ${
              imageDragOver
                ? "border-violet-400 bg-violet-950/40 text-violet-200"
                : "border-gray-700 hover:border-gray-500 bg-gray-800/40 text-gray-400 hover:text-gray-300"
            }`}
          >
            {track.imagePath ? (
              <div className="flex items-center gap-3 pointer-events-none">
                <img
                  src={`${BASE}/${track.imagePath}`}
                  alt="preview"
                  className="w-20 h-12 rounded object-cover flex-shrink-0"
                />
                <div className="flex-1 min-w-0 text-left">
                  <div className="text-sm text-gray-200 truncate font-medium">
                    {track.imageFilename}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    Drop a new image to replace · or click to browse
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="text-2xl mb-2">🖼️</div>
                <p className="text-sm font-medium text-gray-300 mb-0.5">
                  Drop background image here
                </p>
                <p className="text-xs text-gray-500">
                  JPG, PNG, WebP — or click to browse
                </p>
              </>
            )}
          </div>
          <input
            ref={imageInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            className="hidden"
            onChange={(e) => {
              handleImageUpload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      )}

      {/* Animation picker — Step 4 */}
      {step === 4 && (
        <div className="px-4 pb-4 border-t border-gray-800 pt-3 space-y-3">
          {/* Header row: thumbnail + label + preview button */}
          <div className="flex items-center gap-2">
            {track.imagePath ? (
              <img
                src={`${BASE}/${track.imagePath}`}
                alt="thumbnail"
                className="w-6 h-6 rounded object-cover flex-shrink-0"
              />
            ) : (
              <div className="w-6 h-6 rounded bg-gray-700 flex items-center justify-center text-xs text-gray-500">
                ?
              </div>
            )}
            <span className="text-xs text-gray-500 flex-1">Select animations</span>

            {/* Preview button */}
            {track.imagePath && (
              <button
                type="button"
                onClick={previewState === "loading" ? undefined : previewState === "done" || previewState === "error" ? dismissPreview : handlePreview}
                disabled={previewState === "loading"}
                className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors ${
                  previewState === "loading"
                    ? "bg-gray-700 text-gray-400 cursor-not-allowed"
                    : previewState === "done"
                    ? "bg-green-800/50 text-green-300 hover:bg-red-900/40 hover:text-red-300"
                    : previewState === "error"
                    ? "bg-red-900/40 text-red-300 hover:bg-gray-700 hover:text-gray-300"
                    : "bg-gray-800 text-gray-300 hover:bg-violet-900/40 hover:text-violet-300"
                }`}
                title={
                  previewState === "loading" ? "Generating preview…" :
                  previewState === "done" ? "Dismiss preview" :
                  previewState === "error" ? "Dismiss error" :
                  "Generate 5-second preview"
                }
              >
                {previewState === "loading" ? (
                  <>
                    <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                    Rendering…
                  </>
                ) : previewState === "done" ? (
                  <>
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                    </svg>
                    Preview ready · dismiss
                  </>
                ) : previewState === "error" ? (
                  <>✕ Error · dismiss</>
                ) : (
                  <>
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M6.3 2.841A1.5 1.5 0 0 0 4 4.11V15.89a1.5 1.5 0 0 0 2.3 1.269l9.344-5.89a1.5 1.5 0 0 0 0-2.538L6.3 2.84z" />
                    </svg>
                    Preview (5s)
                  </>
                )}
              </button>
            )}
          </div>

          {/* Animation grid */}
          <AnimationPicker
            value={track.animation || ["none"]}
            onChange={(val) => onUpdate(track.id, { animation: val })}
          />

          {/* Custom overlay upload — shown when custom_overlay is selected */}
          {hasCustomOverlay && (
            <div>
              <div className="text-xs text-amber-400 font-medium mb-1.5">
                Custom WebM overlay
              </div>
              <div
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    overlayInputRef.current?.click();
                  }
                }}
                onClick={() => overlayInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOverlayDragOver(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  if (!e.currentTarget.contains(e.relatedTarget)) {
                    setOverlayDragOver(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOverlayDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleOverlayUpload(file);
                }}
                className={`w-full rounded-xl border-2 border-dashed text-center cursor-pointer transition-colors select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                  track.overlayPath ? "py-3 px-3" : "py-5 px-4"
                } ${
                  overlayDragOver
                    ? "border-amber-400 bg-amber-950/40 text-amber-200"
                    : overlayUploading
                    ? "border-amber-700 bg-amber-950/20 text-amber-400"
                    : "border-gray-700 hover:border-amber-700 bg-gray-800/40 text-gray-400 hover:text-gray-300"
                }`}
              >
                {overlayUploading ? (
                  <div className="flex items-center justify-center gap-2 text-xs text-amber-400">
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                    Uploading…
                  </div>
                ) : track.overlayPath ? (
                  <div className="flex items-center gap-3 pointer-events-none">
                    <div className="w-8 h-8 rounded bg-amber-900/40 flex items-center justify-center text-amber-400 text-sm flex-shrink-0">
                      ▶
                    </div>
                    <div className="flex-1 min-w-0 text-left">
                      <div className="text-sm text-gray-200 truncate font-medium">
                        {track.overlayFilename}
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">
                        Drop a new .webm to replace · or click to browse
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-sm font-medium text-gray-300 mb-0.5">
                      Drop .webm overlay here
                    </p>
                    <p className="text-xs text-gray-500">
                      Works best with dark/black-background loops (screen blend)
                    </p>
                  </>
                )}
              </div>
              <input
                ref={overlayInputRef}
                type="file"
                accept=".webm"
                className="hidden"
                onChange={(e) => {
                  handleOverlayUpload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          )}

          {/* Preview error */}
          {previewState === "error" && previewError && (
            <div className="text-xs text-red-400 bg-red-900/20 border border-red-800 rounded-lg px-3 py-2">
              Preview failed: {previewError}
            </div>
          )}

          {/* Preview loading state */}
          {previewState === "loading" && (
            <div className="text-xs text-gray-400 bg-gray-800/60 border border-gray-700 rounded-lg px-3 py-3 flex items-center gap-2">
              <svg className="w-4 h-4 animate-spin text-violet-400 flex-shrink-0" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              <span>Rendering 5-second preview at half resolution… usually takes 5–15 seconds.</span>
            </div>
          )}

          {/* Preview video */}
          {previewState === "done" && previewUrl && (
            <div className="rounded-xl overflow-hidden border border-gray-700">
              <div className="flex items-center justify-between px-3 py-2 bg-gray-800/80 border-b border-gray-700">
                <span className="text-xs text-gray-400 font-medium">5-second preview · 960×540</span>
                <button
                  type="button"
                  onClick={dismissPreview}
                  className="text-gray-500 hover:text-gray-300 text-xs transition-colors"
                >
                  ✕ dismiss
                </button>
              </div>
              <video
                key={previewUrl}
                src={previewUrl}
                controls
                autoPlay
                loop
                className="w-full block"
                style={{ maxHeight: "280px", objectFit: "contain", background: "#000" }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
