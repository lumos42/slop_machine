import { getApiBase } from "../apiBase";

const BASE = getApiBase();

async function request(method, path, body, isFormData = false) {
  const opts = { method, headers: {} };
  if (body) {
    if (isFormData) {
      opts.body = body;
    } else {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
  }
  const res = await fetch(`${BASE}${path}`, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Request failed");
  }
  return res.json();
}

export const api = {
  // Projects
  createProject: (title) => request("POST", "/projects", { title }),
  listProjects: () => request("GET", "/projects"),
  getProject: (id) => request("GET", `/projects/${id}`),
  updateProject: (id, body) => request("PUT", `/projects/${id}`, body),

  // Uploads
  uploadAudio: (file) => {
    const fd = new FormData();
    fd.append("file", file);
    return request("POST", "/upload/audio", fd, true);
  },
  uploadImage: (trackId, file) => {
    const fd = new FormData();
    fd.append("file", file);
    return request("POST", `/upload/image/${trackId}`, fd, true);
  },
  uploadOverlay: (trackId, file) => {
    const fd = new FormData();
    fd.append("file", file);
    return request("POST", `/upload/overlay/${trackId}`, fd, true);
  },

  // Render
  startRender: (payload) => request("POST", "/render", payload),
  getRenderStatus: (jobId) => request("GET", `/render/status/${jobId}`),
  getDownloadUrl: (jobId) => `${BASE}/download/${jobId}`,

  // Preview
  startPreview: (payload) => request("POST", "/preview", payload),
  getPreviewStatus: (previewId) => request("GET", `/preview/status/${previewId}`),
  getPreviewFileUrl: (previewId) => `${BASE}/previews/${previewId}.mp4`,
};
