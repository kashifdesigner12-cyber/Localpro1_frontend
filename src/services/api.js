import axios from "axios";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const TOKEN_KEYS = [
  "token",
  "accessToken",
  "access_token",
  "authToken",
  "auth_token",
  "jwt",
];

const USER_KEYS = ["user", "authUser", "currentUser"];

const api = axios.create({
  baseURL: API_BASE_URL.replace(/\/+$/, ""),
  withCredentials: true,
  timeout: 30000,
  headers: {
    Accept: "application/json",
  },
});

// ----------------------------------------------------
// STORAGE HELPERS
// ----------------------------------------------------

const clearStoredAuth = () => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    for (const key of [...TOKEN_KEYS, ...USER_KEYS]) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    }
  } catch (error) {
    console.warn("[API] Unable to clear stored auth data:", error.message);
  }
};

// ----------------------------------------------------
// GET AUTH TOKEN
// ----------------------------------------------------

const getAuthToken = () => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    for (const key of TOKEN_KEYS) {
      const token =
        window.localStorage.getItem(key) ||
        window.sessionStorage.getItem(key);

      if (!token) continue;

      let parsed = token;

      try {
        parsed = JSON.parse(token);
      } catch {
        // Token is stored as a plain string.
      }

      if (typeof parsed === "string" && parsed.trim()) {
        return parsed.trim();
      }

      if (parsed && typeof parsed === "object") {
        const nestedToken =
          parsed.token ||
          parsed.accessToken ||
          parsed.access_token ||
          parsed.jwt;

        if (typeof nestedToken === "string" && nestedToken.trim()) {
          return nestedToken.trim();
        }
      }
    }
  } catch (error) {
    console.warn("[API] Unable to read stored auth token:", error.message);
  }

  return null;
};

// ----------------------------------------------------
// REQUEST INTERCEPTOR
// Attach Bearer token when available.
// Cookie authentication remains enabled.
// ----------------------------------------------------

api.interceptors.request.use(
  (config) => {
    const token = getAuthToken();

    if (!config.headers) {
      config.headers = {};
    }

    if (token) {
      const existingAuthorization =
        typeof config.headers.get === "function"
          ? config.headers.get("Authorization")
          : config.headers.Authorization || config.headers.authorization;

      if (!existingAuthorization) {
        if (typeof config.headers.set === "function") {
          config.headers.set("Authorization", `Bearer ${token}`);
        } else {
          config.headers.Authorization = `Bearer ${token}`;
        }
      }
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// ----------------------------------------------------
// RESPONSE INTERCEPTOR
// ----------------------------------------------------

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status || null;
    const requestUrl = error.config?.url || "";
    const message =
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message ||
      "Something went wrong. Please try again.";

    if (
      status === 401 &&
      !requestUrl.includes("/auth/login") &&
      !requestUrl.includes("/auth/logout")
    ) {
      clearStoredAuth();
    }

    if (error.response?.data?.message) {
      error.message = error.response.data.message;
    }

    console.error("[API ERROR]", {
      method: error.config?.method?.toUpperCase(),
      url: requestUrl,
      baseURL: error.config?.baseURL,
      status,
      message,
    });

    return Promise.reject(error);
  }
);

export { clearStoredAuth, getAuthToken };
export default api;