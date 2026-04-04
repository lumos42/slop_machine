/** Resolves API / static asset origin for fetches and media URLs. */
export function getApiBase() {
  const v = import.meta.env.VITE_API_URL;
  if (v !== undefined && v !== null) return v;
  return import.meta.env.DEV ? "http://localhost:8000" : "";
}
