import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useWallet } from "../../context/WalletContext";
import {
  confirmClosure,
  confirmFirRegistration,
  confirmStatusUpdate,
  fetchFirDetails,
  prepareClosure,
  prepareStatusUpdate,
} from "../../services/firApi";
import { executeContractTransaction } from "../../services/blockchainService";
import AlertBanner from "../../components/common/AlertBanner";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import StatusBadge, { formatStatusLabel } from "../../components/common/StatusBadge";
import WalletConnectCard from "../../components/blockchain/WalletConnectCard";
import FirVerificationCard from "../../components/blockchain/FirVerificationCard";

const NEXT_ACTIVE_STATUS = {
  REGISTERED: "UNDER_REVIEW",
  UNDER_REVIEW: "INVESTIGATION_IN_PROGRESS",
  INVESTIGATION_IN_PROGRESS: "EVIDENCE_COLLECTED",
  EVIDENCE_COLLECTED: "CHARGESHEET_FILED",
};

function formatDate(dateStr) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleString();
}

export default function OfficerFirDetailPage() {
  const { firId } = useParams();
  const { user } = useAuth();
  const officer = user?.officerProfile;
  const { account, isConnected, isCorrectChain } = useWallet();

  const [fir, setFir] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [statusNotes, setStatusNotes] = useState("");
  const [statusEvidence, setStatusEvidence] = useState("");
  const [closeNotes, setCloseNotes] = useState("");
  const [closeEvidence, setCloseEvidence] = useState("");
  const [manualTxHash, setManualTxHash] = useState("");

  const [txBusy, setTxBusy] = useState(false);
  const [txStage, setTxStage] = useState("");

  const loadFir = useCallback(async () => {
    if (!firId) return;
    setLoading(true);
    setError("");
    try {
      const data = await fetchFirDetails(firId);
      setFir(data);
    } catch (err) {
      setError(err?.message || "Failed to load FIR details.");
      setFir(null);
    } finally {
      setLoading(false);
    }
  }, [firId]);

  useEffect(() => {
    loadFir();
  }, [loadFir]);

  const walletReady =
    Boolean(officer?.isChainAuthorized) &&
    isConnected &&
    isCorrectChain &&
    Boolean(account && officer?.walletAddress) &&
    account.toLowerCase() === officer.walletAddress.toLowerCase();

  const nextStatus = fir ? NEXT_ACTIVE_STATUS[fir.status] || null : null;

  const handlePendingSignAndConfirm = async () => {
    if (!fir || txBusy) return;
    setError("");
    setSuccessMessage("");

    if (!walletReady) {
      setError(
        "Connect your authorized officer MetaMask wallet on the target network to sign registerFIR."
      );
      return;
    }

    setTxBusy(true);
    try {
      setTxStage("Awaiting MetaMask signature for FIRManagement.registerFIR...");
      const txResult = await executeContractTransaction({
        method: "registerFIR",
        args: [fir.firId, fir.currentDataHash],
        expectedSigner: officer.walletAddress,
      });

      setTxStage("Confirming transaction receipt with backend...");
      const updated = await confirmFirRegistration(fir.firId, txResult.txHash);
      setFir(updated);
      setSuccessMessage(
        `FIR ${updated.firId} confirmed on-chain (Tx: ${updated.registerTxHash}).`
      );
    } catch (err) {
      setError(
        err?.message ||
          "Unable to complete pending registration. If MetaMask already mined the transaction, paste its Tx Hash below."
      );
    } finally {
      setTxBusy(false);
      setTxStage("");
    }
  };

  const handleManualTxConfirm = async (e) => {
    e.preventDefault();
    if (!fir || txBusy) return;
    setError("");
    setSuccessMessage("");

    const trimmedHash = manualTxHash.trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(trimmedHash)) {
      setError("Enter a valid 66-character 0x transaction hash.");
      return;
    }

    setTxBusy(true);
    setTxStage("Verifying submitted transaction receipt on-chain...");
    try {
      const updated = await confirmFirRegistration(fir.firId, trimmedHash);
      setFir(updated);
      setManualTxHash("");
      setSuccessMessage(
        `FIR ${updated.firId} confirmed on-chain using Tx ${updated.registerTxHash}.`
      );
    } catch (err) {
      setError(err?.message || "Failed to verify submitted transaction hash.");
    } finally {
      setTxBusy(false);
      setTxStage("");
    }
  };

  const handleStatusUpdate = async (e) => {
    e.preventDefault();
    if (!fir || !nextStatus || txBusy) return;

    setError("");
    setSuccessMessage("");

    if (statusNotes.trim().length < 3) {
      setError("Investigation update notes must be at least 3 characters.");
      return;
    }

    if (!walletReady) {
      setError(
        "Connect your authorized officer MetaMask wallet on the target network before updating status."
      );
      return;
    }

    setTxBusy(true);
    try {
      const payload = {
        newStatus: nextStatus,
        notes: statusNotes.trim(),
      };
      if (statusEvidence.trim()) {
        payload.evidenceSummary = statusEvidence.trim();
      }

      setTxStage(`Preparing canonical SHA-256 hash for ${formatStatusLabel(nextStatus)}...`);
      const prepared = await prepareStatusUpdate(fir.firId, payload);

      setTxStage("Awaiting MetaMask signature for FIRManagement.updateFIRStatus...");
      const txResult = await executeContractTransaction(prepared.blockchainPayload);

      setTxStage("Verifying status update event and persisting in PostgreSQL...");
      const updatedFir = await confirmStatusUpdate(fir.firId, {
        ...payload,
        txHash: txResult.txHash,
      });

      setFir(updatedFir);
      setStatusNotes("");
      setStatusEvidence("");
      setSuccessMessage(
        `Status updated to ${formatStatusLabel(updatedFir.status)} (Tx: ${txResult.txHash}).`
      );
    } catch (err) {
      setError(err?.message || "Failed to update FIR status.");
    } finally {
      setTxBusy(false);
      setTxStage("");
    }
  };

  const handleCloseFir = async (e) => {
    e.preventDefault();
    if (!fir || fir.isClosed || txBusy) return;

    setError("");
    setSuccessMessage("");

    if (closeNotes.trim().length < 3) {
      setError("Closure notes must be at least 3 characters.");
      return;
    }

    if (!walletReady) {
      setError(
        "Connect your authorized officer MetaMask wallet on the target network before closing the FIR."
      );
      return;
    }

    setTxBusy(true);
    try {
      const payload = {
        notes: closeNotes.trim(),
      };
      if (closeEvidence.trim()) {
        payload.evidenceSummary = closeEvidence.trim();
      }

      setTxStage("Preparing final canonical SHA-256 hash for closure...");
      const prepared = await prepareClosure(fir.firId, payload);

      setTxStage("Awaiting MetaMask signature for FIRManagement.closeFIR...");
      const txResult = await executeContractTransaction(prepared.blockchainPayload);

      setTxStage("Verifying FIRClosed event and finalizing closure in PostgreSQL...");
      const closedFir = await confirmClosure(fir.firId, {
        ...payload,
        txHash: txResult.txHash,
      });

      setFir(closedFir);
      setCloseNotes("");
      setCloseEvidence("");
      setSuccessMessage(
        `FIR ${closedFir.firId} closed permanently on-chain (Tx: ${closedFir.closeTxHash}).`
      );
    } catch (err) {
      setError(err?.message || "Failed to close FIR.");
    } finally {
      setTxBusy(false);
      setTxStage("");
    }
  };

  return (
    <>
      <WalletConnectCard expectedWalletAddress={officer?.walletAddress || null} />

      {error && (
        <AlertBanner
          variant="error"
          message={error}
          onDismiss={() => setError("")}
        />
      )}

      {successMessage && (
        <AlertBanner
          variant="success"
          message={successMessage}
          onDismiss={() => setSuccessMessage("")}
        />
      )}

      {loading ? (
        <div className="card">
          <LoadingSpinner label="Loading FIR details..." />
        </div>
      ) : !fir ? (
        <div className="card">
          <p style={{ marginBottom: "0.75rem" }}>FIR record could not be loaded.</p>
          <Link to="/officer/firs" className="btn btn-outline btn-sm">
            ← Back to FIR Records
          </Link>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 style={{ fontSize: "1.1rem" }}>
                  FIR Record — <span className="mono">{fir.firId}</span>
                </h3>
                <p style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)" }}>
                  {fir.incidentTitle} • Station {fir.stationCode}
                </p>
              </div>
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                <StatusBadge status={fir.status} />
                <StatusBadge status={fir.chainSyncStatus} />
                <Link to="/officer/firs" className="btn btn-outline btn-sm">
                  All FIRs
                </Link>
              </div>
            </div>

            <div className="verification-grid" style={{ marginBottom: "1.25rem" }}>
              <div className="verification-item">
                <span className="wallet-meta-label">Complainant (Off-Chain)</span>
                <div>
                  {fir.complainantName} ({fir.complainantPhone})
                </div>
              </div>
              <div className="verification-item">
                <span className="wallet-meta-label">Complainant Address</span>
                <div>{fir.complainantAddress}</div>
              </div>
              <div className="verification-item">
                <span className="wallet-meta-label">Category &amp; Location</span>
                <div>
                  {fir.incidentCategory} • {fir.incidentLocation}
                </div>
              </div>
              <div className="verification-item">
                <span className="wallet-meta-label">Incident Date</span>
                <div>{formatDate(fir.incidentDate)}</div>
              </div>
              <div className="verification-item verification-full">
                <span className="wallet-meta-label">Incident Description</span>
                <div>{fir.incidentDescription}</div>
              </div>
              <div className="verification-item verification-full">
                <span className="wallet-meta-label">Current Canonical SHA-256 Hash</span>
                <div className="mono">{fir.currentDataHash}</div>
              </div>
              <div className="verification-item verification-full">
                <span className="wallet-meta-label">Registration Tx Hash</span>
                <div className="mono">{fir.registerTxHash || "Pending confirmation"}</div>
              </div>
              {fir.closeTxHash && (
                <div className="verification-item verification-full">
                  <span className="wallet-meta-label">Closure Tx Hash</span>
                  <div className="mono">{fir.closeTxHash}</div>
                </div>
              )}
            </div>

            {txBusy && txStage && (
              <div style={{ marginBottom: "1rem" }}>
                <LoadingSpinner label={txStage} />
              </div>
            )}

            {/* Pending Registration Recovery */}
            {fir.chainSyncStatus === "PENDING" && (
              <div
                className="card"
                style={{
                  backgroundColor: "var(--color-warning-bg)",
                  borderColor: "#fde68a",
                  marginBottom: "1rem",
                }}
              >
                <h4 style={{ fontSize: "0.98rem", marginBottom: "0.45rem" }}>
                  Pending Blockchain Registration
                </h4>
                <p style={{ fontSize: "0.86rem", marginBottom: "0.85rem" }}>
                  This FIR is saved in PostgreSQL, but its on-chain `registerFIR`
                  transaction has not been confirmed yet.
                </p>
                <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginBottom: "0.85rem" }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handlePendingSignAndConfirm}
                    disabled={txBusy || !walletReady}
                  >
                    Sign &amp; Anchor via MetaMask
                  </button>
                </div>
                <form onSubmit={handleManualTxConfirm} className="lookup-bar">
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Or paste existing 0x... transaction hash to verify"
                    aria-label="Existing registration transaction hash"
                    value={manualTxHash}
                    onChange={(e) => setManualTxHash(e.target.value)}
                    disabled={txBusy}
                  />
                  <button
                    type="submit"
                    className="btn btn-navy btn-sm"
                    disabled={txBusy || !officer?.isChainAuthorized}
                  >
                    Confirm Existing Tx
                  </button>
                </form>
              </div>
            )}

            {/* Active Lifecycle Controls */}
            {fir.chainSyncStatus === "CONFIRMED" && !fir.isClosed && (
              <div className="form-grid">
                {nextStatus ? (
                  <form
                    onSubmit={handleStatusUpdate}
                    className="card"
                    style={{ backgroundColor: "var(--color-bg-subtle)" }}
                  >
                    <h4 style={{ fontSize: "0.98rem", marginBottom: "0.5rem" }}>
                      Advance Investigation Status
                    </h4>
                    <p
                      style={{
                        fontSize: "0.84rem",
                        color: "var(--color-text-secondary)",
                        marginBottom: "0.75rem",
                      }}
                    >
                      Next valid transition:{" "}
                      <strong>{formatStatusLabel(fir.status)}</strong> →{" "}
                      <strong>{formatStatusLabel(nextStatus)}</strong>
                    </p>
                    <div style={{ display: "grid", gap: "0.75rem" }}>
                      <div className="form-field">
                        <label htmlFor="upd-notes" className="form-label">
                          Investigation Update Notes *
                        </label>
                        <textarea
                          id="upd-notes"
                          className="form-textarea"
                          placeholder="Record findings, actions taken, or chargesheet summary..."
                          value={statusNotes}
                          onChange={(e) => setStatusNotes(e.target.value)}
                          disabled={txBusy}
                        />
                      </div>
                      <div className="form-field">
                        <label htmlFor="upd-evidence" className="form-label">
                          Evidence Summary (Optional)
                        </label>
                        <input
                          id="upd-evidence"
                          type="text"
                          className="form-input"
                          value={statusEvidence}
                          onChange={(e) => setStatusEvidence(e.target.value)}
                          disabled={txBusy}
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={txBusy || !walletReady}
                      >
                        {txBusy
                          ? "Processing..."
                          : `Update to ${formatStatusLabel(nextStatus)}`}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div
                    className="card"
                    style={{ backgroundColor: "var(--color-bg-subtle)" }}
                  >
                    <h4 style={{ fontSize: "0.98rem", marginBottom: "0.45rem" }}>
                      Final Active Stage Reached
                    </h4>
                    <p style={{ fontSize: "0.86rem", color: "var(--color-text-secondary)" }}>
                      This FIR is at <strong>CHARGESHEET FILED</strong>. Use the
                      closure form to finalize and close the FIR on-chain.
                    </p>
                  </div>
                )}

                <form
                  onSubmit={handleCloseFir}
                  className="card"
                  style={{ backgroundColor: "var(--color-bg-subtle)" }}
                >
                  <h4 style={{ fontSize: "0.98rem", marginBottom: "0.5rem" }}>
                    Close FIR On-Chain
                  </h4>
                  <p
                    style={{
                      fontSize: "0.84rem",
                      color: "var(--color-text-secondary)",
                      marginBottom: "0.75rem",
                    }}
                  >
                    Closing an FIR is permanent under FIRManagement.sol. No further
                    status edits are allowed after closure.
                  </p>
                  <div style={{ display: "grid", gap: "0.75rem" }}>
                    <div className="form-field">
                      <label htmlFor="close-notes" className="form-label">
                        Final Closure Notes *
                      </label>
                      <textarea
                        id="close-notes"
                        className="form-textarea"
                        placeholder="Summarize final resolution or court disposition..."
                        value={closeNotes}
                        onChange={(e) => setCloseNotes(e.target.value)}
                        disabled={txBusy}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor="close-evidence" className="form-label">
                        Closure Report Reference (Optional)
                      </label>
                      <input
                        id="close-evidence"
                        type="text"
                        className="form-input"
                        value={closeEvidence}
                        onChange={(e) => setCloseEvidence(e.target.value)}
                        disabled={txBusy}
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-danger"
                      disabled={txBusy || !walletReady}
                    >
                      {txBusy ? "Processing..." : "Close FIR & Sign in MetaMask"}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {fir.isClosed && (
              <AlertBanner
                variant="success"
                message={`This FIR was permanently closed on ${formatDate(fir.closedAt)}.`}
              />
            )}
          </div>

          {/* Investigation History */}
          <div className="card">
            <div className="card-header">
              <h3 style={{ fontSize: "1.05rem" }}>
                Investigation &amp; Blockchain Audit Trail (
                {fir.investigationRecords?.length || 0})
              </h3>
            </div>

            {!fir.investigationRecords || fir.investigationRecords.length === 0 ? (
              <p style={{ color: "var(--color-text-secondary)", fontSize: "0.9rem" }}>
                No investigation records found.
              </p>
            ) : (
              <div className="timeline-list">
                {fir.investigationRecords.map((rec) => (
                  <div key={rec.id} className="timeline-item">
                    <div className="timeline-header">
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                        {rec.previousStatus && (
                          <>
                            <StatusBadge status={rec.previousStatus} />
                            <span>→</span>
                          </>
                        )}
                        <StatusBadge status={rec.newStatus} />
                      </div>
                      <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                        {formatDate(rec.createdAt)}
                      </span>
                    </div>
                    <p style={{ fontSize: "0.9rem", marginTop: "0.45rem" }}>{rec.notes}</p>
                    {rec.evidenceSummary && (
                      <div style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)", marginTop: "0.25rem" }}>
                        <strong>Evidence:</strong> <span>{rec.evidenceSummary}</span>
                      </div>
                    )}
                    <div className="mono" style={{ fontSize: "0.76rem", color: "var(--color-text-muted)", marginTop: "0.4rem" }}>
                      Hash: {rec.canonicalDataHash}
                      {rec.txHash ? ` | Tx: ${rec.txHash}` : ""}
                      {rec.blockNumber !== null && rec.blockNumber !== undefined
                        ? ` | Block #${rec.blockNumber}`
                        : ""}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <FirVerificationCard
            firId={fir.firId}
            chainSyncStatus={fir.chainSyncStatus}
          />
        </>
      )}
    </>
  );
}
