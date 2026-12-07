import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { fetchMyComplaints } from "../../services/complaintApi";
import { fetchFirDetails, fetchMyFirs } from "../../services/firApi";
import AlertBanner from "../../components/common/AlertBanner";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import StatusBadge, { formatStatusLabel } from "../../components/common/StatusBadge";
import FirVerificationCard from "../../components/blockchain/FirVerificationCard";

function formatDate(dateStr) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleString();
}

function SearchIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function buildTrackingQrPayload(fir) {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";
  return `${origin}/citizen/tracking?firId=${encodeURIComponent(fir.firId)}`;
}

export default function CitizenTrackingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialFirId = searchParams.get("firId") || "";

  const [complaints, setComplaints] = useState([]);
  const [firs, setFirs] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState("");

  const [lookupFirId, setLookupFirId] = useState(initialFirId);
  const [selectedFir, setSelectedFir] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState("");
  const lastLoadedFirRef = useRef("");

  const loadFirDetail = useCallback(
    async (firIdToLoad) => {
      const trimmed = firIdToLoad.trim();
      if (!trimmed) return;
      lastLoadedFirRef.current = trimmed;
      setLoadingDetail(true);
      setDetailError("");
      try {
        const fir = await fetchFirDetails(trimmed);
        lastLoadedFirRef.current = fir.firId;
        setSelectedFir(fir);
        setLookupFirId(fir.firId);
        setSearchParams({ firId: fir.firId }, { replace: true });
      } catch (err) {
        setSelectedFir(null);
        setDetailError(
          err?.message || "Unable to load FIR details. Verify you own this FIR record."
        );
      } finally {
        setLoadingDetail(false);
      }
    },
    [setSearchParams]
  );

  const loadRecords = useCallback(async () => {
    setLoadingList(true);
    setListError("");
    try {
      const [myComplaints, myFirs] = await Promise.all([
        fetchMyComplaints(),
        fetchMyFirs(),
      ]);
      setComplaints(myComplaints);
      setFirs(myFirs);
    } catch (err) {
      setListError(err?.message || "Failed to load your complaints and FIR records.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    if (initialFirId && lastLoadedFirRef.current !== initialFirId) {
      loadFirDetail(initialFirId);
    }
  }, [initialFirId, loadFirDetail]);

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    if (!lookupFirId.trim()) {
      setDetailError("Enter an FIR ID to track.");
      return;
    }
    loadFirDetail(lookupFirId);
  };

  const qrValue = selectedFir ? buildTrackingQrPayload(selectedFir) : "";

  return (
    <>
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Track Your FIR</h1>
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-secondary)" }}>
            Inspect real-time investigation milestones, QR verification, and on-chain
            integrity.
          </p>
        </div>
        <Link to="/citizen/submit-complaint" className="btn btn-primary btn-sm">
          + File Complaint
        </Link>
      </div>

      <div className="card">
        <label
          htmlFor="track-fir-input"
          className="form-label"
          style={{ display: "block", marginBottom: "0.5rem" }}
        >
          Enter FIR Number
        </label>
        <form onSubmit={handleLookupSubmit} className="lookup-bar">
          <div className="input-icon-wrap" style={{ flex: 1, minWidth: "240px" }}>
            <span className="input-icon-prefix">
              <SearchIcon />
            </span>
            <input
              id="track-fir-input"
              type="text"
              className="form-input input-with-icon"
              placeholder="e.g. FIR-2026-A1B2C3D4"
              aria-label="FIR ID"
              value={lookupFirId}
              onChange={(e) => setLookupFirId(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loadingDetail}>
            {loadingDetail ? "Tracking..." : "Track"}
          </button>
        </form>
      </div>

      {detailError && (
        <AlertBanner
          variant="error"
          message={detailError}
          onDismiss={() => setDetailError("")}
        />
      )}

      {loadingDetail && (
        <div className="card">
          <LoadingSpinner label="Loading FIR details and status history..." />
        </div>
      )}

      {selectedFir && !loadingDetail && (
        <>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 style={{ fontSize: "1.08rem" }}>
                  FIR Details — <span className="mono">{selectedFir.firId}</span>
                </h3>
                <p style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)" }}>
                  {selectedFir.incidentTitle} • Station {selectedFir.stationCode}
                </p>
              </div>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <StatusBadge status={selectedFir.status} />
                <StatusBadge status={selectedFir.chainSyncStatus} />
              </div>
            </div>

            <div className="tracking-split-grid" style={{ marginBottom: "1.35rem" }}>
              <div>
                <h4 style={{ fontSize: "0.96rem", marginBottom: "0.9rem" }}>
                  Investigation Timeline
                </h4>

                <div className="vertical-timeline">
                  {selectedFir.complaint && (
                    <div className="vertical-timeline-step">
                      <span className="timeline-node timeline-node-done" aria-hidden="true">
                        ✓
                      </span>
                      <div className="timeline-node-content">
                        <div className="timeline-step-title">Complaint Registered</div>
                        <div className="timeline-step-time">
                          Ref: {selectedFir.complaint.complaintNumber}
                        </div>
                      </div>
                    </div>
                  )}

                  {!selectedFir.investigationRecords ||
                  selectedFir.investigationRecords.length === 0 ? (
                    <div className="vertical-timeline-step">
                      <span className="timeline-node timeline-node-done" aria-hidden="true">
                        ✓
                      </span>
                      <div className="timeline-node-content">
                        <div className="timeline-step-title">FIR Generated</div>
                        <div className="timeline-step-time">
                          {formatDate(selectedFir.registeredAt)}
                        </div>
                      </div>
                    </div>
                  ) : (
                    selectedFir.investigationRecords.map((rec, index) => {
                      const isLast =
                        index === selectedFir.investigationRecords.length - 1;
                      const isActiveInProgress =
                        isLast && !selectedFir.isClosed && rec.newStatus !== "CLOSED";
                      const title =
                        rec.newStatus === "REGISTERED"
                          ? "FIR Generated"
                          : formatStatusLabel(rec.newStatus);

                      return (
                        <div key={rec.id} className="vertical-timeline-step">
                          <span
                            className={`timeline-node ${
                              isActiveInProgress
                                ? "timeline-node-active"
                                : "timeline-node-done"
                            }`}
                            aria-hidden="true"
                          >
                            {isActiveInProgress ? "●" : "✓"}
                          </span>
                          <div className="timeline-node-content">
                            <div className="timeline-step-title">{title}</div>
                            <div className="timeline-step-time">
                              {formatDate(rec.createdAt)}
                              {isActiveInProgress ? " • In Progress..." : ""}
                            </div>
                            <div className="timeline-step-detail">
                              <p>{rec.notes}</p>
                              {rec.evidenceSummary && (
                                <div
                                  style={{
                                    color: "var(--color-text-secondary)",
                                    marginTop: "0.25rem",
                                  }}
                                >
                                  <strong>Evidence:</strong>{" "}
                                  <span>{rec.evidenceSummary}</span>
                                </div>
                              )}
                              <div
                                style={{
                                  fontSize: "0.78rem",
                                  color: "var(--color-text-muted)",
                                  marginTop: "0.35rem",
                                }}
                              >
                                Officer: {rec.officer?.rank} ({rec.officer?.badgeNumber})
                                {rec.txHash ? ` • Tx: ${rec.txHash}` : ""}
                                {rec.blockNumber !== null && rec.blockNumber !== undefined
                                  ? ` • Block #${rec.blockNumber}`
                                  : ""}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <aside
                className="qr-summary-panel"
                aria-label="FIR QR Code and Blockchain Status"
              >
                <div
                  className="qr-frame"
                  data-qr-value={qrValue}
                >
                  <QRCodeSVG
                    value={qrValue}
                    size={156}
                    level="M"
                    title={`QR code for ${selectedFir.firId}`}
                  />
                </div>
                <div className="qr-fir-id mono">{selectedFir.firId}</div>
                <div
                  className={`qr-status-row ${
                    selectedFir.chainSyncStatus === "CONFIRMED"
                      ? "qr-status-verified"
                      : "qr-status-pending"
                  }`}
                >
                  <span aria-hidden="true">
                    {selectedFir.chainSyncStatus === "CONFIRMED" ? "✓" : "⏳"}
                  </span>
                  <span>
                    {selectedFir.chainSyncStatus === "CONFIRMED"
                      ? "Verified on Blockchain"
                      : "Pending Blockchain Confirmation"}
                  </span>
                </div>
                <p style={{ fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
                  Scan to open live tracking for this FIR record.
                </p>
              </aside>
            </div>

            <div className="verification-grid">
              <div className="verification-item">
                <span className="wallet-meta-label">Category</span>
                <div>{selectedFir.incidentCategory}</div>
              </div>
              <div className="verification-item">
                <span className="wallet-meta-label">Incident Location</span>
                <div>{selectedFir.incidentLocation}</div>
              </div>
              <div className="verification-item">
                <span className="wallet-meta-label">Registering Officer</span>
                <div>
                  {selectedFir.registeringOfficer
                    ? `${selectedFir.registeringOfficer.rank} (${selectedFir.registeringOfficer.badgeNumber})`
                    : "—"}
                </div>
              </div>
              <div className="verification-item">
                <span className="wallet-meta-label">Registered At</span>
                <div>{formatDate(selectedFir.registeredAt)}</div>
              </div>
              <div className="verification-item verification-full">
                <span className="wallet-meta-label">Current Canonical SHA-256 Hash</span>
                <div className="mono">{selectedFir.currentDataHash}</div>
              </div>
              {selectedFir.registerTxHash && (
                <div className="verification-item verification-full">
                  <span className="wallet-meta-label">Registration Tx Hash</span>
                  <div className="mono">{selectedFir.registerTxHash}</div>
                </div>
              )}
              {selectedFir.closeTxHash && (
                <div className="verification-item verification-full">
                  <span className="wallet-meta-label">Closure Tx Hash</span>
                  <div className="mono">{selectedFir.closeTxHash}</div>
                </div>
              )}
            </div>
          </div>

          <FirVerificationCard
            firId={selectedFir.firId}
            chainSyncStatus={selectedFir.chainSyncStatus}
          />
        </>
      )}

      {listError && (
        <AlertBanner
          variant="error"
          message={listError}
          onDismiss={() => setListError("")}
        />
      )}

      {loadingList ? (
        <div className="card">
          <LoadingSpinner label="Loading your complaints and FIR records..." />
        </div>
      ) : (
        <>
          <div className="card">
            <div className="card-header">
              <h3 style={{ fontSize: "1.05rem" }}>My FIR Records ({firs.length})</h3>
            </div>

            {firs.length === 0 ? (
              <p style={{ color: "var(--color-text-secondary)", fontSize: "0.92rem" }}>
                No FIRs have been registered from your complaints yet.
              </p>
            ) : (
              <div className="table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>FIR ID</th>
                      <th>Incident Title</th>
                      <th>Category</th>
                      <th>Station</th>
                      <th>Status</th>
                      <th>Chain Sync</th>
                      <th>Registered</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {firs.map((fir) => (
                      <tr key={fir.id}>
                        <td className="mono">{fir.firId}</td>
                        <td>{fir.incidentTitle}</td>
                        <td>{fir.incidentCategory}</td>
                        <td className="mono">{fir.stationCode}</td>
                        <td>
                          <StatusBadge status={fir.status} />
                        </td>
                        <td>
                          <StatusBadge status={fir.chainSyncStatus} />
                        </td>
                        <td>{formatDate(fir.registeredAt)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => loadFirDetail(fir.firId)}
                          >
                            View Timeline &amp; Verify
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h3 style={{ fontSize: "1.05rem" }}>
                My Submitted Complaints ({complaints.length})
              </h3>
            </div>

            {complaints.length === 0 ? (
              <p style={{ color: "var(--color-text-secondary)", fontSize: "0.92rem" }}>
                No submitted complaints found.
              </p>
            ) : (
              <div className="table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Complaint No.</th>
                      <th>Title</th>
                      <th>Station</th>
                      <th>Status</th>
                      <th>Review Note</th>
                      <th>Linked FIR</th>
                      <th>Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {complaints.map((cmp) => (
                      <tr key={cmp.id}>
                        <td className="mono">{cmp.complaintNumber}</td>
                        <td>{cmp.incidentTitle}</td>
                        <td className="mono">{cmp.stationCode}</td>
                        <td>
                          <StatusBadge status={cmp.status} />
                        </td>
                        <td>{cmp.rejectionReason || "—"}</td>
                        <td>
                          {cmp.fir ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline mono"
                              onClick={() => loadFirDetail(cmp.fir.firId)}
                            >
                              {cmp.fir.firId}
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>{formatDate(cmp.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
