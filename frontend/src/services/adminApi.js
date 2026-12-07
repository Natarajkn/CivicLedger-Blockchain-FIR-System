import { apiClient } from "./apiClient";

export async function fetchSystemStats() {
  const { data } = await apiClient.get("/admin/stats");
  return data.data.stats;
}

export async function fetchAllUsers(params = {}) {
  const { data } = await apiClient.get("/admin/users", { params });
  return data.data.users;
}

export async function updateUserStatus(userId, isActive) {
  const { data } = await apiClient.patch(`/admin/users/${userId}/status`, {
    isActive,
  });
  return data.data.user;
}

export async function fetchAllOfficers() {
  const { data } = await apiClient.get("/admin/officers");
  return data.data.officers;
}

export async function createOfficer(payload) {
  const { data } = await apiClient.post("/admin/officers", payload);
  return data.data.officer;
}

export async function authorizeOfficer(officerId, authorizedTxHash) {
  const { data } = await apiClient.patch(
    `/admin/officers/${officerId}/authorize`,
    authorizedTxHash ? { authorizedTxHash } : {}
  );
  return data.data.officer;
}

export async function revokeOfficer(officerId, revokedTxHash) {
  const { data } = await apiClient.patch(
    `/admin/officers/${officerId}/revoke`,
    revokedTxHash ? { revokedTxHash } : {}
  );
  return data.data.officer;
}
