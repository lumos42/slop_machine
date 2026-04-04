const TRANSITIONS = [
  { id: "none", label: "Cut" },
  { id: "fade", label: "Fade" },
  { id: "wipeleft", label: "Wipe Left" },
  { id: "wiperight", label: "Wipe Right" },
  { id: "slideleft", label: "Slide Left" },
  { id: "slideright", label: "Slide Right" },
  { id: "circleclose", label: "Circle Close" },
];

export default function TransitionPicker({ value, onChange }) {
  const type = value?.type ?? "fade";
  const silence = value?.silence_seconds ?? 0;

  return (
    <div className="bg-gray-900 rounded-2xl border border-gray-800 p-6">
      <h3 className="font-semibold text-white mb-4">Track Transitions</h3>

      <div className="mb-4">
        <label className="block text-sm text-gray-400 mb-2">Transition Type</label>
        <div className="flex flex-wrap gap-2">
          {TRANSITIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChange({ type: t.id, silence_seconds: silence })}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                type === t.id
                  ? "bg-violet-600 text-white"
                  : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-300"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm text-gray-400 mb-2">
          Silence Gap Between Tracks:{" "}
          <span className="text-white font-medium">{silence}s</span>
        </label>
        <input
          type="range"
          min="0"
          max="10"
          step="0.5"
          value={silence}
          onChange={(e) =>
            onChange({ type, silence_seconds: parseFloat(e.target.value) })
          }
          className="w-full accent-violet-500"
        />
        <div className="flex justify-between text-xs text-gray-600 mt-1">
          <span>0s</span>
          <span>10s</span>
        </div>
      </div>
    </div>
  );
}
