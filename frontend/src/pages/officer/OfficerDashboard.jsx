import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { fetchComplaints } from "../../services/complaintApi";
import { fetchAllFirs } from "../../services/firApi";
import AlertBanner from "../../components/common/AlertBanner";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import StatCard from "../../components/common/StatCard";
import StatusBadge from "../../components/common/StatusBadge";
import WalletConnectCard from "../../components/blockchain/WalletConnectCard";

function formatDate(dateStr) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleString();
}

export default function OfficerDashboard() {
  const { user } = useAuth();
  const officer = user?.officerProfile;

  const [complaints, setComplaints] = useState([]);
  const [firs, setFirs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [allComplaints, allFirs] = await Promise.all([
        fetchComplaints(),
        fetchAllFirs(),
      ]);
      setComplaints(allComplaints);
      setFirs(allFirs);
    } catch (err) {
      setError(err?.message || "Unable to load officer dashboard data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openComplaints = complaints.filter((c) =>
    ["SUBMITTED", "UNDER_REVIEW"].includes(c.status)
  );
  const pendingChainFirs = firs.filter((f) => f.chainSyncStatus === "PENDING");
  const activeFirs = firs.filter((f) => !f.isClosed);
  const closedFirs = firs.filter((f) => f.isClosed);

  return (
    <>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 style={{ fontSize: "1.1rem" }}>Police Officer Profile</h3>
            <p style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)" }}>
              Authorized officers sign FIR registrations, updates, and closures directly
              through MetaMask.
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap" }}>
            <Link to="/officer/complaints" className="btn btn-outline btn-sm">
              Complaints Queue
            </Link>
            <Link to="/officer/register-fir" className="btn btn-primary btn-sm">
              + Register FIR
            </Link>
          </div>
        </div>

        {!officer?.isChainAuthorized && (
          <div style={{ marginBottom: "1rem" }}>
            <AlertBanner
              variant="warning"
              message="Your officer account is not currently authorized by an Admin. FIR registration and status updates are disabled until authorized."
            />
          </div>
        )}

        <div className="wallet-meta-grid">
          <div>
            <span className="wallet-meta-label">Officer Name</span>
            <div>{user?.fullName || "—"}</div>
          </div>
          <div>
            <span className="wallet-meta-label">Badge &amp; Rank</span>
            <div>
              {officer ? `${officer.rank} • ${officer.badgeNumber}` : "—"}
            </div>
          </div>
          <div>
            <span className="wallet-meta-label">Station</span>
            <div>
              {officer ? `${officer.stationName} (${officer.stationCode})` : "—"}
            </div>
          </div>
          <div>
            <span className="wallet-meta-label">Chain Authorization</span>
            <div>
              <span
                className={`badge ${
                  officer?.isChainAuthorized ? "badge-success" : "badge-danger"
                }`}
              >
                {officer?.isChainAuthorized ? "Authorized" : "Unauthorized / Revoked"}
              </span>
            </div>
          </div>
        </div>
      </div>

      <WalletConnectCard expectedWalletAddress={officer?.walletAddress || null} />

      {error && (
        <AlertBanner
          variant="error"
          message={error}
          onDismiss={() => setError("")}
        />
      )}

      {loading ? (
        <div className="card">
          <LoadingSpinner label="Loading complaints and FIR records..." />
        </div>
      ) : (
        <>
          <div className="stats-grid">
            <StatCard
              label="Total Complaints"
              value={complaints.length}
              meta={`${openComplaints.length} pending review`}
            />
            <StatCard
              label="Active FIRs"
              value={activeFirs.length}
              meta={`${pendingChainFirs.length} pending chain sync`}
            />
            <StatCard
              label="Closed FIRs"
              value={closedFirs.length}
              meta="Finalized on-chain"
            />
            <StatCard
              label="Total FIRs"
              value={firs.length}
              meta="Registered in system"
            />
          </div>

          <div className="card">
            <div className="card-header">
              <h3 style={{ fontSize: "1.05rem" }}>
                Pending Citizen Complaints ({openComplaints.length})
              </h3>
              <Link to="/officer/complaints" style={{ fontSize: "0.86rem", fontWeight: 600 }}>
                Review all complaints →
              </Link>
            </div>

            {openComplaints.length === 0 ? (
              <p style={{ color: "var(--color-text-secondary)", fontSize: "0.9rem" }}>
                No pending citizen complaints awaiting conversion.
              </p>
            ) : (
              <div className="table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Complaint No.</th>
                      <th>Title</th>
                      <th>Category</th>
                      <th>Station</th>
                      <th>Status</th>
                      <th>Submitted</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {openComplaints.slice(0, 5).map((cmp) => (
                      <tr key={cmp.id}>
                        <td className="mono">{cmp.complaintNumber}</td>
                        <td>{cmp.incidentTitle}</td>
                        <td>{cmp.incidentCategory}</td>
                        <td className="mono">{cmp.stationCode}</td>
                        <td>
                          <StatusBadge status={cmp.status} />
                        </td>
                        <td>{formatDate(cmp.createdAt)}</td>
                        <td>
                          <Link
                            to="/officer/complaints"
                            className="btn btn-outline btn-sm"
                          >
                            Review
                          </Link>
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
              <h3 style={{ fontSize: "1.05rem" }}>Recent FIR Activities</h3>
              <Link to="/officer/firs" style={{ fontSize: "0.86rem", fontWeight: 600 }}>
                View all FIRs →
              </Link>
            </div>

            {firs.length === 0 ? (
              <p style={{ color: "var(--color-text-secondary)", fontSize: "0.9rem" }}>
                No FIR records registered yet.
              </p>
            ) : (
              <div className="table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>FIR ID</th>
                      <th>Title</th>
                      <th>Station</th>
                      <th>Status</th>
                      <th>Chain Sync</th>
                      <th>Last Updated</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {firs.slice(0, 6).map((fir) => (
                      <tr key={fir.id}>
                        <td className="mono">{fir.firId}</td>
                        <td>{fir.incidentTitle}</td>
                        <td className="mono">{fir.stationCode}</td>
                        <td>
                          <StatusBadge status={fir.status} />
                        </td>
                        <td>
                          <StatusBadge status={fir.chainSyncStatus} />
                        </td>
                        <td>{formatDate(fir.updatedAt)}</td>
                        <td>
                          <Link
                            to={`/officer/firs/${encodeURIComponent(fir.firId)}`}
                            className="btn btn-navy btn-sm"
                          >
                            Manage
                          </Link>
                        </td>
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
