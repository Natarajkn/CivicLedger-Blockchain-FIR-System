import { apiClient } from "./apiClient";

export async function submitComplaint(payload) {
  const { data } = await apiClient.post("/complaints", payload);
  return data.data.complaint;
}

export async function fetchMyComplaints() {
  const { data } = await apiClient.get("/complaints/my");
  return data.data.complaints;
}

export async function fetchComplaints(params = {}) {
  const { data } = await apiClient.get("/complaints", { params });
  return data.data.complaints;
}

export async function fetchComplaintById(complaintId) {
  const { data } = await apiClient.get(`/complaints/${complaintId}`);
  return data.data.complaint;
}

export async function rejectComplaint(complaintId, rejectionReason) {
  const { data } = await apiClient.patch(`/complaints/${complaintId}/reject`, {
    rejectionReason,
  });
  return data.data.complaint;
}

export async function convertComplaintToFir(complaintId, payload = {}) {
  const { data } = await apiClient.post(
    `/complaints/${complaintId}/convert`,
    payload
  );
  return data.data;
}
