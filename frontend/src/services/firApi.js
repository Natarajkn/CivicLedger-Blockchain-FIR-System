import { apiClient } from "./apiClient";

export async function fetchMyFirs() {
  const { data } = await apiClient.get("/firs/my");
  return data.data.firs;
}

export async function fetchAllFirs(params = {}) {
  const { data } = await apiClient.get("/firs", { params });
  return data.data.firs;
}

export async function registerDirectFir(payload) {
  const { data } = await apiClient.post("/firs", payload);
  return data.data;
}

export async function fetchFirDetails(firId) {
  const { data } = await apiClient.get(`/firs/${encodeURIComponent(firId)}`);
  return data.data.fir;
}

export async function fetchFirStatus(firId) {
  const { data } = await apiClient.get(
    `/firs/${encodeURIComponent(firId)}/status`
  );
  return data.data.fir;
}

export async function verifyFirIntegrity(firId) {
  const { data } = await apiClient.get(
    `/firs/${encodeURIComponent(firId)}/verify`
  );
  return data.data.verification;
}

export async function confirmFirRegistration(firId, txHash) {
  const { data } = await apiClient.post(
    `/firs/${encodeURIComponent(firId)}/confirm-registration`,
    { txHash }
  );
  return data.data.fir;
}

export async function prepareStatusUpdate(firId, payload) {
  const { data } = await apiClient.post(
    `/firs/${encodeURIComponent(firId)}/status/prepare`,
    payload
  );
  return data.data;
}

export async function confirmStatusUpdate(firId, payload) {
  const { data } = await apiClient.post(
    `/firs/${encodeURIComponent(firId)}/status/confirm`,
    payload
  );
  return data.data.fir;
}

export async function prepareClosure(firId, payload) {
  const { data } = await apiClient.post(
    `/firs/${encodeURIComponent(firId)}/close/prepare`,
    payload
  );
  return data.data;
}

export async function confirmClosure(firId, payload) {
  const { data } = await apiClient.post(
    `/firs/${encodeURIComponent(firId)}/close/confirm`,
    payload
  );
  return data.data.fir;
}
