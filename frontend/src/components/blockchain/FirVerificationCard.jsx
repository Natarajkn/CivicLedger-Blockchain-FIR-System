import { useEffect, useState } from "react";
import { verifyFirIntegrity } from "../../services/firApi";
import AlertBanner from "../common/AlertBanner";
import LoadingSpinner from "../common/LoadingSpinner";
import StatusBadge from "../common/StatusBadge";

export default function FirVerificationCard({
  firId,
  chainSyncStatus,
  autoVerify = false,
}) {
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleVerify = async () => {
    if (!firId) return;
    setLoading(true);
    setError("");
    try {
      const result = await verifyFirIntegrity(firId);
      setVerification(result);
    } catch (err) {
      setError(
        err?.message ||
          "Unable to verify FIR integrity against the blockchain right now."
      );
      setVerification(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setVerification(null);
    setError("");
    if (autoVerify && firId && chainSyncStatus === "CONFIRMED") {
      handleVerify();
    }
  }, [firId, chainSyncStatus, autoVerify]);

  if (!firId) return null;

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 style={{ fontSize: "1.05rem" }}>Blockchain Integrity Verification</h3>
          <p style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)" }}>
            Recomputes the off-chain canonical SHA-256 hash and compares it against
            FIRManagement.sol.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-navy btn-sm"
          onClick={handleVerify}
          disabled={loading}
        >
          {loading ? "Verifying..." : "Verify Against Blockchain"}
        </button>
      </div>

      {chainSyncStatus === "PENDING" && !verification && (
        <div style={{ marginBottom: "0.75rem" }}>
          <AlertBanner
            variant="warning"
            message="This FIR is currently pending on-chain confirmation by the registering police officer."
          />
        </div>
      )}

      {loading && <LoadingSpinner label="Querying smart contract and verifying SHA-256 hash..." />}

      {error && (
        <AlertBanner
          variant="error"
          message={error}
          onDismiss={() => setError("")}
        />
      )}

      {verification && !loading && (
        <div style={{ display: "grid", gap: "1rem" }}>
          <div
            className={`alert ${
              verification.isVerified ? "alert-success" : "alert-error"
            }`}
            role="status"
          >
            <div>
              <strong>
                {verification.isVerified
                  ? "VERIFIED: Record Integrity Confirmed"
                  : "TAMPERED / MISMATCH: Integrity Check Failed"}
              </strong>
              <div style={{ fontSize: "0.85rem", marginTop: "0.2rem" }}>
                {verification.isVerified
                  ? "The off-chain PostgreSQL record matches the immutable SHA-256 digest and lifecycle status stored on-chain."
                  : "The recomputed off-chain hash or status does not match the on-chain smart contract record."}
              </div>
            </div>
            <span
              className={`badge ${
                verification.isVerified ? "badge-success" : "badge-danger"
              }`}
            >
              {verification.isVerified ? "VERIFIED" : "TAMPERED"}
            </span>
          </div>

          <div className="verification-grid">
            <div className="verification-item">
              <span className="wallet-meta-label">FIR Identifier</span>
              <div className="mono">{verification.firId}</div>
            </div>
            <div className="verification-item">
              <span className="wallet-meta-label">Off-Chain vs On-Chain Status</span>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <StatusBadge status={verification.offChainStatus} />
                <span>vs</span>
                <StatusBadge status={verification.onChainStatus || "NOT_FOUND"} />
              </div>
            </div>
            <div className="verification-item verification-full">
              <span className="wallet-meta-label">Recomputed Off-Chain SHA-256 Hash</span>
              <div className="mono">{verification.offChainHash}</div>
            </div>
            <div className="verification-item verification-full">
              <span className="wallet-meta-label">On-Chain Smart Contract Hash</span>
              <div className="mono">
                {verification.onChainHash || "Not anchored on-chain"}
              </div>
            </div>
            <div className="verification-item">
              <span className="wallet-meta-label">Stored DB Hash</span>
              <div className="mono">{verification.storedHash}</div>
            </div>
            <div className="verification-item">
              <span className="wallet-meta-label">Closed On-Chain</span>
              <div>{verification.isClosedOnChain ? "Yes (CLOSED)" : "No (Active)"}</div>
            </div>
            {verification.onChainRecord && (
              <>
                <div className="verification-item">
                  <span className="wallet-meta-label">Registering Officer Wallet</span>
                  <div className="mono">{verification.onChainRecord.registeredBy}</div>
                </div>
                <div className="verification-item">
                  <span className="wallet-meta-label">Last Updating Officer Wallet</span>
                  <div className="mono">{verification.onChainRecord.updatedBy}</div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
