import { useEffect, useState } from "react";
import { api } from "../api/client";

export default function ProjectSelector({ onSelect }) {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [error, setError] = useState(null);

  useEffect(() => {
    api
      .listProjects()
      .then(setProjects)
      .catch(() => setError("Failed to load projects"))
      .finally(() => setLoading(false));
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const project = await api.createProject(newTitle.trim());
      onSelect(project);
    } catch {
      setError("Failed to create project");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-6 py-12">
      <div className="mb-10 text-center">
        <h1 className="text-4xl font-bold text-white tracking-tight mb-2">
          Slop Machine
        </h1>
        <p className="text-gray-400">Batch music video renderer</p>
      </div>

      <div className="bg-gray-900 rounded-2xl border border-gray-800 p-6 mb-6">
        <h2 className="text-lg font-semibold text-white mb-4">New Project</h2>
        <form onSubmit={handleCreate} className="flex gap-3">
          <input
            className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-violet-500"
            placeholder="Project title..."
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            disabled={creating}
          />
          <button
            type="submit"
            disabled={creating || !newTitle.trim()}
            className="bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium px-5 py-2 rounded-lg transition-colors"
          >
            {creating ? "Creating…" : "Create"}
          </button>
        </form>
      </div>

      {error && (
        <div className="bg-red-900/40 border border-red-700 rounded-lg px-4 py-3 text-red-300 text-sm mb-4">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-gray-500">Loading projects…</div>
      ) : projects.length === 0 ? (
        <div className="text-center py-12 text-gray-600">
          No projects yet. Create one above.
        </div>
      ) : (
        <div className="bg-gray-900 rounded-2xl border border-gray-800 overflow-hidden">
          <h2 className="text-lg font-semibold text-white px-6 py-4 border-b border-gray-800">
            Existing Projects
          </h2>
          <ul>
            {projects.map((p, i) => (
              <li key={p.id}>
                <button
                  onClick={() => onSelect(p)}
                  className={`w-full text-left px-6 py-4 hover:bg-gray-800 transition-colors flex items-center gap-4 ${
                    i > 0 ? "border-t border-gray-800" : ""
                  }`}
                >
                  <div className="w-10 h-10 rounded-lg bg-gray-700 flex items-center justify-center text-gray-400 text-lg flex-shrink-0">
                    🎬
                  </div>
                  <div>
                    <div className="font-medium text-white">{p.title}</div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      {p.tracks?.length ?? 0} tracks
                    </div>
                  </div>
                  <svg
                    className="ml-auto text-gray-600 w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 5l7 7-7 7"
                    />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
