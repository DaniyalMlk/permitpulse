let csrfToken = "";

export function setCsrfToken(token) {
  csrfToken = token || "";
}

export function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const method = (options.method || "GET").toUpperCase();
  if (csrfToken && method !== "GET" && method !== "HEAD") {
    headers.set("X-CSRF-Token", csrfToken);
  }
  return fetch(url, { ...options, headers, credentials: "same-origin" });
}

export async function readBody(response) {
  try {
    const data = await response.json();
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}
