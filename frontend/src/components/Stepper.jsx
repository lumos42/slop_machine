const STEPS = [
  { label: "Projects", short: "Projects" },
  { label: "Upload Audio", short: "Audio" },
  { label: "Arrange & Preview", short: "Arrange" },
  { label: "Assign Images", short: "Images" },
  { label: "Animations", short: "Animate" },
  { label: "Render", short: "Render" },
];

export default function Stepper({ currentStep }) {
  return (
    <nav className="flex items-center gap-1 px-6 py-4 bg-gray-900 border-b border-gray-800">
      {STEPS.map((step, idx) => {
        const isComplete = idx < currentStep;
        const isActive = idx === currentStep;
        return (
          <div key={idx} className="flex items-center gap-1">
            <div
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium transition-colors
                ${isActive ? "bg-violet-600 text-white" : ""}
                ${isComplete ? "bg-gray-700 text-gray-300" : ""}
                ${!isActive && !isComplete ? "text-gray-600" : ""}
              `}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold
                  ${isActive ? "bg-white text-violet-600" : ""}
                  ${isComplete ? "bg-green-500 text-white" : ""}
                  ${!isActive && !isComplete ? "bg-gray-700 text-gray-500" : ""}
                `}
              >
                {isComplete ? "✓" : idx + 1}
              </span>
              <span className="hidden sm:inline">{step.label}</span>
              <span className="sm:hidden">{step.short}</span>
            </div>
            {idx < STEPS.length - 1 && (
              <div
                className={`h-px w-4 sm:w-6 transition-colors ${
                  isComplete ? "bg-gray-500" : "bg-gray-800"
                }`}
              />
            )}
          </div>
        );
      })}
    </nav>
  );
}
