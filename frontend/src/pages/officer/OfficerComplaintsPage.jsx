import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useWallet } from "../../context/WalletContext";
import {
  convertComplaintToFir,
  fetchComplaints,
  rejectComplaint,
} from "../../services/complaintApi";
import { confirmFirRegistration } from "../../services/firApi";
import { executeContractTransaction } from "../../services/blockchainService";
import AlertBanner from "../../components/common/AlertBanner";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import StatusBadge from "../../components/common/StatusBadge";
import WalletConnectCard from "../../components/blockchain/WalletConnectCard";

function formatDate(dateStr) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleString();
}

export default function OfficerComplaintsPage() {
  const { user } = useAuth();
  const officer = user?.officerProfile;
  const { account, isConnected, isCorrectChain } = useWallet();

  const [complaints, setComplaints] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [stationFilter, setStationFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successInfo, setSuccessInfo] = useState(null);

  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [conversionNotes, setConversionNotes] = useState("");
  const [evidenceSummary, setEvidenceSummary] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionStage, setActionStage] = useState("");
  const [pendingRecoveryFirId, setPendingRecoveryFirId] = useState("");

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (stationFilter.trim()) params.stationCode = stationFilter.trim().toUpperCase();
      const data = await fetchComplaints(params);
      setComplaints(data);
    } catch (err) {
      setError(err?.message || "Failed to fetch citizen complaints.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, stationFilter]);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  const walletReady =
    Boolean(officer?.isChainAuthorized) &&
    isConnected &&
    isCorrectChain &&
    Boolean(account && officer?.walletAddress) &&
    account.toLowerCase() === officer.walletAddress.toLowerCase();

  const handleSelectComplaint = (complaint) => {
    setSelectedComplaint(complaint);
    setConversionNotes(
      `FIR registered from complaint ${complaint.complaintNumber}.`
    );
    setEvidenceSummary("");
    setRejectionReason("");
    setError("");
    setPendingRecoveryFirId("");
  };

  const handleConvertToFir = async (e) => {
    e.preventDefault();
    if (!selectedComplaint || actionBusy) return;

    setError("");
    setSuccessInfo(null);
    setPendingRecoveryFirId("");

    if (!walletReady) {
      setError(
        "Connect your authorized officer MetaMask wallet on the target network before converting a complaint to FIR."
      );
      return;
    }

    setActionBusy(true);
    let createdFirId = null;

    try {
      setActionStage("Creating off-chain FIR & canonical SHA-256 hash...");
      const payload = {};
      if (conversionNotes.trim()) payload.notes = conversionNotes.trim();
      if (evidenceSummary.trim()) payload.evidenceSummary = evidenceSummary.trim();

      const prepared = await convertComplaintToFir(selectedComplaint.id, payload);
      createdFirId = prepared.fir.firId;

      setActionStage("Awaiting MetaMask signature for FIRManagement.registerFIR...");
      const txResult = await executeContractTransaction(prepared.blockchainPayload);

      setActionStage("Verifying transaction receipt and event on backend...");
      const confirmedFir = await confirmFirRegistration(
        createdFirId,
        txResult.txHash
      );

      setSuccessInfo({
        message: `Complaint ${selectedComplaint.complaintNumber} converted and anchored on-chain as ${confirmedFir.firId}.`,
        firId: confirmedFir.firId,
        txHash: confirmedFir.registerTxHash,
      });
      setSelectedComplaint(null);
      await loadComplaints();
    } catch (err) {
      if (createdFirId) {
        setPendingRecoveryFirId(createdFirId);
        setError(
          `Off-chain FIR ${createdFirId} was created, but blockchain confirmation did not complete: ${err?.message}. Open the FIR detail page to sign or submit the transaction hash.`
        );
        await loadComplaints();
      } else {
        setError(err?.message || "Failed to convert complaint to FIR.");
      }
    } finally {
      setActionBusy(false);
      setActionStage("");
    }
  };

  const handleRejectComplaint = async (e) => {
    e.preventDefault();
    if (!selectedComplaint || actionBusy) return;

    setError("");
    setSuccessInfo(null);

    if (rejectionReason.trim().length < 5) {
      setError("Rejection reason must be at least 5 characters.");
      return;
    }

    setActionBusy(true);
    setActionStage("Recording complaint rejection...");
    try {
      const updated = await rejectComplaint(
        selectedComplaint.id,
        rejectionReason.trim()
      );
      setSuccessInfo({
        message: `Complaint ${updated.complaintNumber} marked as REJECTED.`,
      });
      setSelectedComplaint(null);
      await loadComplaints();
    } catch (err) {
      setError(err?.message || "Unable to reject complaint.");
    } finally {
      setActionBusy(false);
      setActionStage("");
    }
  };

  return (
    <>
      <WalletConnectCard expectedWalletAddress={officer?.walletAddress || null} />

      <div className="card">
        <div className="card-header">
          <div>
            <h3 style={{ fontSize: "1.08rem" }}>Citizen Complaints Queue</h3>
            <p style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)" }}>
              Review incoming complaints and convert eligible reports into on-chain FIRs.
            </p>
          </div>
          <Link to="/officer/register-fir" className="btn btn-primary btn-sm">
            + Direct FIR Registration
          </Link>
        </div>

        <div className="lookup-bar" style={{ marginBottom: "1rem" }}>
          <select
            className="form-select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ maxWidth: "220px" }}
          >
            <option value="">All Statuses</option>
            <option value="SUBMITTED">SUBMITTED</option>
            <option value="UNDER_REVIEW">UNDER REVIEW</option>
            <option value="CONVERTED_TO_FIR">CONVERTED TO FIR</option>
            <option value="REJECTED">REJECTED</option>
          </select>

          <input
            type="text"
            className="form-input"
            placeholder="Station code (e.g., STN-101)"
            aria-label="Filter by station code"
            value={stationFilter}
            onChange={(e) => setStationFilter(e.target.value)}
            style={{ maxWidth: "240px" }}
          />

          <button
            type="button"
            className="btn btn-outline"
            onClick={loadComplaints}
            disabled={loading}
          >
            Refresh
          </button>
        </div>

        {error && (
          <div style={{ marginBottom: "1rem" }}>
            <AlertBanner
              variant="error"
              message={error}
              onDismiss={() => setError("")}
            />
          </div>
        )}

        {pendingRecoveryFirId && (
          <div style={{ marginBottom: "1rem" }}>
            <Link
              to={`/officer/firs/${encodeURIComponent(pendingRecoveryFirId)}`}
              className="btn btn-navy btn-sm"
            >
              Recover Pending FIR {pendingRecoveryFirId} →
            </Link>
          </div>
        )}

        {successInfo && (
          <div style={{ marginBottom: "1rem" }}>
            <AlertBanner
              variant="success"
              message={
                successInfo.txHash
                  ? `${successInfo.message} (Tx: ${successInfo.txHash})`
                  : successInfo.message
              }
              onDismiss={() => setSuccessInfo(null)}
            />
            {successInfo.firId && (
              <div style={{ marginTop: "0.5rem" }}>
                <Link
                  to={`/officer/firs/${encodeURIComponent(successInfo.firId)}`}
                  className="btn btn-outline btn-sm"
                >
                  Open FIR {successInfo.firId} →
                </Link>
              </div>
            )}
          </div>
        )}

        {loading ? (
          <LoadingSpinner label="Loading complaints from PostgreSQL..." />
        ) : complaints.length === 0 ? (
          <p style={{ color: "var(--color-text-secondary)", fontSize: "0.92rem" }}>
            No complaints match the current filter criteria.
          </p>
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Complaint No.</th>
                  <th>Complainant</th>
                  <th>Incident Title</th>
                  <th>Category</th>
                  <th>Station</th>
                  <th>Status</th>
                  <th>FIR Link</th>
                  <th>Submitted</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {complaints.map((cmp) => (
                  <tr key={cmp.id}>
                    <td className="mono">{cmp.complaintNumber}</td>
                    <td>
                      <div>{cmp.complainantName}</div>
                      <div style={{ fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
                        {cmp.complainantPhone}
                      </div>
                    </td>
                    <td>{cmp.incidentTitle}</td>
                    <td>{cmp.incidentCategory}</td>
                    <td className="mono">{cmp.stationCode}</td>
                    <td>
                      <StatusBadge status={cmp.status} />
                    </td>
                    <td>
                      {cmp.fir ? (
                        <Link
                          to={`/officer/firs/${encodeURIComponent(cmp.fir.firId)}`}
                          className="mono"
                        >
                          {cmp.fir.firId}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{formatDate(cmp.createdAt)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => handleSelectComplaint(cmp)}
                      >
                        {["SUBMITTED", "UNDER_REVIEW"].includes(cmp.status) && !cmp.fir
                          ? "Review / Convert"
                          : "Inspect"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedComplaint && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 style={{ fontSize: "1.06rem" }}>
                Complaint Review —{" "}
                <span className="mono">{selectedComplaint.complaintNumber}</span>
              </h3>
              <p style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)" }}>
                {selectedComplaint.incidentTitle} • Station{" "}
                {selectedComplaint.stationCode}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setSelectedComplaint(null)}
              disabled={actionBusy}
            >
              Close Panel
            </button>
          </div>

          <div className="verification-grid" style={{ marginBottom: "1.25rem" }}>
            <div className="verification-item">
              <span className="wallet-meta-label">Complainant Name</span>
              <div>{selectedComplaint.complainantName}</div>
            </div>
            <div className="verification-item">
              <span className="wallet-meta-label">Complainant Contact</span>
              <div>
                {selectedComplaint.complainantPhone}
                {selectedComplaint.complainantEmail
                  ? ` • ${selectedComplaint.complainantEmail}`
                  : ""}
              </div>
            </div>
            <div className="verification-item verification-full">
              <span className="wallet-meta-label">Complainant Address (Off-Chain)</span>
              <div>{selectedComplaint.complainantAddress}</div>
            </div>
            <div className="verification-item">
              <span className="wallet-meta-label">Incident Location &amp; Date</span>
              <div>
                {selectedComplaint.incidentLocation} (
                {formatDate(selectedComplaint.incidentDate)})
              </div>
            </div>
            <div className="verification-item">
              <span className="wallet-meta-label">Status</span>
              <div>
                <StatusBadge status={selectedComplaint.status} />
              </div>
            </div>
            <div className="verification-item verification-full">
              <span className="wallet-meta-label">Description</span>
              <div>{selectedComplaint.incidentDescription}</div>
            </div>
            {selectedComplaint.accusedDetails && (
              <div className="verification-item">
                <span className="wallet-meta-label">Accused Details</span>
                <div>{selectedComplaint.accusedDetails}</div>
              </div>
            )}
            {selectedComplaint.witnessDetails && (
              <div className="verification-item">
                <span className="wallet-meta-label">Witness Details</span>
                <div>{selectedComplaint.witnessDetails}</div>
              </div>
            )}
          </div>

          {actionBusy && actionStage && (
            <div style={{ marginBottom: "1rem" }}>
              <LoadingSpinner label={actionStage} />
            </div>
          )}

          {["SUBMITTED", "UNDER_REVIEW"].includes(selectedComplaint.status) &&
          !selectedComplaint.fir ? (
            <div className="form-grid">
              <form
                onSubmit={handleConvertToFir}
                className="card"
                style={{ backgroundColor: "var(--color-bg-subtle)" }}
              >
                <h4 style={{ fontSize: "0.98rem", marginBottom: "0.75rem" }}>
                  Convert to On-Chain FIR
                </h4>
                <div style={{ display: "grid", gap: "0.75rem" }}>
                  <div className="form-field">
                    <label htmlFor="conv-notes" className="form-label">
                      Registration Notes
                    </label>
                    <textarea
                      id="conv-notes"
                      className="form-textarea"
                      value={conversionNotes}
                      onChange={(e) => setConversionNotes(e.target.value)}
                      disabled={actionBusy}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="conv-evidence" className="form-label">
                      Initial Evidence Summary (Optional)
                    </label>
                    <input
                      id="conv-evidence"
                      type="text"
                      className="form-input"
                      value={evidenceSummary}
                      onChange={(e) => setEvidenceSummary(e.target.value)}
                      disabled={actionBusy}
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={actionBusy || !walletReady}
                  >
                    {actionBusy
                      ? "Processing..."
                      : "Convert & Sign FIR in MetaMask"}
                  </button>
                </div>
              </form>

              <form
                onSubmit={handleRejectComplaint}
                className="card"
                style={{ backgroundColor: "var(--color-bg-subtle)" }}
              >
                <h4 style={{ fontSize: "0.98rem", marginBottom: "0.75rem" }}>
                  Reject Ineligible Complaint
                </h4>
                <div style={{ display: "grid", gap: "0.75rem" }}>
                  <div className="form-field">
                    <label htmlFor="rej-reason" className="form-label">
                      Rejection Reason *
                    </label>
                    <textarea
                      id="rej-reason"
                      className="form-textarea"
                      placeholder="Explain why this complaint cannot be converted to an FIR..."
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      disabled={actionBusy}
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-danger"
                    disabled={actionBusy || !officer?.isChainAuthorized}
                  >
                    {actionBusy ? "Processing..." : "Reject Complaint"}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <AlertBanner
              variant="info"
              message={
                selectedComplaint.fir
                  ? `This complaint has already been converted to ${selectedComplaint.fir.firId}.`
                  : `This complaint is in ${selectedComplaint.status} state.`
              }
            />
          )}
        </div>
      )}
    </>
  );
}
