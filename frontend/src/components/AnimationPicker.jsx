const ANIMATIONS = [
  { id: "none", label: "Static", desc: "No animation" },
  { id: "audio_visualizer", label: "Waveform", desc: "Classic waveform bar at bottom" },
  { id: "showcqt", label: "CQT Analyser", desc: "Piano-key frequency spectrum strip" },
  { id: "showfreqs", label: "Freq Bars", desc: "Violet log-scale frequency bars" },
  { id: "avectorscope", label: "Vectorscope", desc: "Stereo Lissajous in corner" },
  { id: "spectrum", label: "Spectrogram", desc: "Intensity spectrum overlay" },
  { id: "ken_burns", label: "Ken Burns", desc: "Slow zoom/pan on image" },
  { id: "twinkling_stars", label: "Twinkling Stars", desc: "Transparent particle loop overlay" },
  { id: "vignette_pulse", label: "Vignette Pulse", desc: "Brightness pulse effect" },
  { id: "custom_overlay", label: "Custom Overlay", desc: "Upload your own .webm loop" },
];

export default function AnimationPicker({ value = ["none"], onChange }) {
  function toggle(id) {
    if (id === "none") {
      onChange(["none"]);
      return;
    }
    let next = value.includes(id)
      ? value.filter((v) => v !== id)
      : [...value.filter((v) => v !== "none"), id];
    if (next.length === 0) next = ["none"];
    onChange(next);
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {ANIMATIONS.map((anim) => {
        const selected = value.includes(anim.id);
        const isCustom = anim.id === "custom_overlay";
        return (
          <button
            key={anim.id}
            type="button"
            onClick={() => toggle(anim.id)}
            className={`text-left p-3 rounded-xl border transition-colors ${
              selected
                ? isCustom
                  ? "border-amber-500 bg-amber-900/30 text-amber-200"
                  : "border-violet-500 bg-violet-900/30 text-violet-200"
                : "border-gray-700 bg-gray-800/50 text-gray-400 hover:border-gray-600 hover:text-gray-300"
            }`}
          >
            <div className="font-medium text-sm">{anim.label}</div>
            <div className="text-xs mt-0.5 opacity-70">{anim.desc}</div>
          </button>
        );
      })}
    </div>
  );
}
