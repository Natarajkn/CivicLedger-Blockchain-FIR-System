import axios from "axios";
import { env } from "../config/env";

export const TOKEN_STORAGE_KEY = "fir_auth_token";

export class ApiClientError extends Error {
  constructor(message, { status = 500, code = "API_ERROR", details = null } = {}) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export const apiClient = axios.create({
  baseURL: env.apiBaseUrl,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status ?? 0;
    const serverError = error?.response?.data?.error;

    if (serverError) {
      return Promise.reject(
        new ApiClientError(serverError.message || "Request failed.", {
          status,
          code: serverError.code || "API_ERROR",
          details: serverError.details || null,
        })
      );
    }

    if (error?.code === "ECONNABORTED") {
      return Promise.reject(
        new ApiClientError("Backend request timed out. Please try again.", {
          status: 408,
          code: "REQUEST_TIMEOUT",
        })
      );
    }

    return Promise.reject(
      new ApiClientError(
        error?.message || "Unable to reach the backend server.",
        {
          status,
          code: "NETWORK_ERROR",
        }
      )
    );
  }
);
