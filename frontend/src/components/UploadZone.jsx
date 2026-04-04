import { useRef, useState } from "react";
import { api } from "../api/client";

export default function UploadZone({ onTracksAdded }) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState([]);
  const inputRef = useRef(null);

  const ALLOWED = [".mp3", ".wav", ".flac", ".aac", ".ogg", ".m4a"];

  function filterFiles(fileList) {
    return Array.from(fileList).filter((f) => {
      const ext = "." + f.name.split(".").pop().toLowerCase();
      return ALLOWED.includes(ext);
    });
  }

  async function handleFiles(files) {
    const valid = filterFiles(files);
    if (!valid.length) {
      setErrors(["No supported audio files found (mp3, wav, flac, aac, ogg, m4a)"]);
      return;
    }
    setErrors([]);
    setUploading(true);
    const results = [];
    const errs = [];
    for (const file of valid) {
      try {
        const track = await api.uploadAudio(file);
        results.push(track);
      } catch (e) {
        errs.push(`${file.name}: ${e.message}`);
      }
    }
    setUploading(false);
    if (errs.length) setErrors(errs);
    if (results.length) onTracksAdded(results);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  }

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-colors ${
          dragging
            ? "border-violet-400 bg-violet-950/30"
            : "border-gray-700 hover:border-gray-600 hover:bg-gray-900/50"
        }`}
      >
        <div className="text-4xl mb-3">🎵</div>
        <p className="text-gray-300 font-medium mb-1">
          {uploading ? "Uploading…" : "Drop audio files here"}
        </p>
        <p className="text-gray-600 text-sm">
          MP3, WAV, FLAC, AAC, OGG, M4A — or click to browse
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".mp3,.wav,.flac,.aac,.ogg,.m4a"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
      </div>

      {errors.map((err, i) => (
        <div
          key={i}
          className="bg-red-900/40 border border-red-700 rounded-lg px-4 py-2 text-red-300 text-sm"
        >
          {err}
        </div>
      ))}
    </div>
  );
}
