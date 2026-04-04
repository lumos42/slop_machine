import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";

const POLL_INTERVAL = 2000;

export default function RenderModal({ jobId, onClose }) {
  const [status, setStatus] = useState("pending");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState(null);
  const intervalRef = useRef(null);

  useEffect(() => {
    if (!jobId) return;

    function poll() {
      api
        .getRenderStatus(jobId)
        .then((data) => {
          setStatus(data.status);
          setProgress(data.progress ?? 0);
          if (data.status === "done") {
            clearInterval(intervalRef.current);
            setDownloadUrl(api.getDownloadUrl(jobId));
          } else if (data.status === "error") {
            clearInterval(intervalRef.current);
            setError(data.error || "Render failed");
          }
        })
        .catch((e) => {
          clearInterval(intervalRef.current);
          setError(e.message);
        });
    }

    poll();
    intervalRef.current = setInterval(poll, POLL_INTERVAL);
    return () => clearInterval(intervalRef.current);
  }, [jobId]);

  const progressPct = Math.round(progress * 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="bg-gray-900 border border-gray-700 rounded-2xl p-8 w-full max-w-md mx-4 shadow-2xl">
        <div className="text-center mb-6">
          {status === "done" ? (
            <div className="text-5xl mb-3">🎬</div>
          ) : status === "error" ? (
            <div className="text-5xl mb-3">❌</div>
          ) : (
            <div className="text-5xl mb-3 animate-pulse">⚙️</div>
          )}
          <h2 className="text-xl font-bold text-white">
            {status === "done"
              ? "Render Complete!"
              : status === "error"
              ? "Render Failed"
              : status === "running"
              ? "Rendering…"
              : "Starting render…"}
          </h2>
          {status !== "done" && status !== "error" && (
            <p className="text-gray-500 text-sm mt-1">
              This may take a while. Do not close this window.
            </p>
          )}
        </div>

        {/* Progress bar */}
        {status !== "error" && (
          <div className="mb-6">
            <div className="flex justify-between text-xs text-gray-500 mb-2">
              <span>Progress</span>
              <span>{progressPct}%</span>
            </div>
            <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  status === "done" ? "bg-green-500" : "bg-violet-500"
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="bg-red-900/40 border border-red-700 rounded-lg px-4 py-3 text-red-300 text-sm mb-6">
            {error}
          </div>
        )}

        {/* Job ID */}
        <div className="text-xs text-gray-700 mb-6 font-mono truncate text-center">
          job: {jobId}
        </div>

        <div className="flex gap-3">
          {downloadUrl && (
            <a
              href={downloadUrl}
              download
              className="flex-1 bg-green-600 hover:bg-green-500 text-white font-semibold py-2.5 rounded-xl text-center transition-colors"
            >
              Download MP4
            </a>
          )}
          <button
            onClick={onClose}
            className={`${
              downloadUrl ? "flex-1" : "w-full"
            } bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium py-2.5 rounded-xl transition-colors`}
            disabled={status === "running" || status === "pending"}
          >
            {status === "running" || status === "pending" ? "Rendering…" : "Close"}
          </button>
        </div>
      </div>
    </div>
  );
}
