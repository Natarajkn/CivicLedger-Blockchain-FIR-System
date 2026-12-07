import { apiClient } from "./apiClient";

export async function registerCitizen(payload) {
  const { data } = await apiClient.post("/auth/register", payload);
  return data.data;
}

export async function loginUser(payload) {
  const { data } = await apiClient.post("/auth/login", payload);
  return data.data;
}

export async function fetchCurrentUser() {
  const { data } = await apiClient.get("/auth/me");
  return data.data.user;
}

export async function checkBackendHealth() {
  const { data } = await apiClient.get("/health");
  return data;
}
