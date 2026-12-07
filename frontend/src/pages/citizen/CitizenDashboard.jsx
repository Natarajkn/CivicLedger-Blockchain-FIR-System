import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { fetchMyComplaints } from "../../services/complaintApi";
import { fetchMyFirs } from "../../services/firApi";
import AlertBanner from "../../components/common/AlertBanner";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import StatCard from "../../components/common/StatCard";
import StatusBadge, { formatStatusLabel } from "../../components/common/StatusBadge";

function formatShortDate(dateStr) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateTime(dateStr) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleString();
}

function DashboardIcon({ type }) {
  const props = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
  };

  switch (type) {
    case "complaints":
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="12" y2="17" />
        </svg>
      );
    case "active":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <polyline points="9 12 11.5 14.5 16 9.5" />
        </svg>
      );
    case "closed":
      return (
        <svg {...props}>
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <path d="M12 2L4 5v6c0 5.5 3.4 10.6 8 12 4.6-1.4 8-6.5 8-12V5l-8-3z" />
          <polyline points="9 12 11 14 15 10" />
        </svg>
      );
  }
}

export default function CitizenDashboard() {
  const { user } = useAuth();
  const [complaints, setComplaints] = useState([]);
  const [firs, setFirs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [myComplaints, myFirs] = await Promise.all([
        fetchMyComplaints(),
        fetchMyFirs(),
      ]);
      setComplaints(myComplaints);
      setFirs(myFirs);
    } catch (err) {
      setError(err?.message || "Failed to load citizen dashboard records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const pendingComplaints = complaints.filter((c) =>
    ["SUBMITTED", "UNDER_REVIEW"].includes(c.status)
  ).length;
  const activeFirs = firs.filter((f) => !f.isClosed).length;
  const closedFirs = firs.filter((f) => f.isClosed).length;
  const confirmedFirs = firs.filter(
    (f) => f.chainSyncStatus === "CONFIRMED"
  ).length;

  const blockchainStatValue =
    confirmedFirs > 0
      ? "Verified ✓"
      : firs.length > 0
      ? "Pending Sync"
      : "No FIRs Yet";

  const recentActivities = [
    ...firs.map((fir) => ({
      key: `fir-${fir.id}`,
      to: `/citizen/tracking?firId=${encodeURIComponent(fir.firId)}`,
      tone: fir.isClosed ? "green" : "amber",
      symbol: fir.isClosed ? "✓" : "•",
      title: `${fir.firId} — ${formatStatusLabel(fir.status)}`,
      subtitle: `${fir.incidentTitle} • Station ${fir.stationCode} • Chain: ${fir.chainSyncStatus}`,
      date: fir.updatedAt || fir.registeredAt,
    })),
    ...complaints.map((cmp) => ({
      key: `cmp-${cmp.id}`,
      to: cmp.fir
        ? `/citizen/tracking?firId=${encodeURIComponent(cmp.fir.firId)}`
        : "/citizen/tracking",
      tone: cmp.status === "CONVERTED_TO_FIR" ? "green" : "blue",
      symbol: cmp.status === "CONVERTED_TO_FIR" ? "✓" : "i",
      title: `${cmp.complaintNumber} — ${cmp.incidentTitle}`,
      subtitle: `Complaint ${formatStatusLabel(cmp.status)}${
        cmp.fir ? ` • Linked ${cmp.fir.firId}` : ""
      }`,
      date: cmp.createdAt,
    })),
  ]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 6);

  return (
    <>
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Citizen Dashboard</h1>
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-secondary)" }}>
            Monitor complaints, active FIR progress, and on-chain verification status.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
          <Link to="/citizen/submit-complaint" className="btn btn-primary btn-sm">
            + File Complaint
          </Link>
          <Link to="/citizen/tracking" className="btn btn-outline btn-sm">
            My FIRs &amp; Tracking
          </Link>
        </div>
      </div>

      {error && (
        <AlertBanner
          variant="error"
          message={error}
          onDismiss={() => setError("")}
        />
      )}

      {loading ? (
        <div className="card">
          <LoadingSpinner label="Loading your complaints and FIR status summary..." />
        </div>
      ) : (
        <>
          <div className="stats-grid">
            <StatCard
              accent="blue"
              icon={<DashboardIcon type="complaints" />}
              label="Total Complaints"
              value={complaints.length}
              meta={`${pendingComplaints} awaiting review`}
            />
            <StatCard
              accent="green"
              icon={<DashboardIcon type="active" />}
              label="Active FIRs"
              value={activeFirs}
              meta="Under ongoing investigation"
            />
            <StatCard
              accent="amber"
              icon={<DashboardIcon type="closed" />}
              label="Closed FIRs"
              value={closedFirs}
              meta="Completed & finalized"
            />
            <StatCard
              accent="purple"
              icon={<DashboardIcon type="blockchain" />}
              label="Blockchain"
              value={blockchainStatValue}
              meta={`${confirmedFirs} of ${firs.length} confirmed on-chain`}
            />
          </div>

          <div className="card">
            <div className="card-header">
              <h3 style={{ fontSize: "1.08rem" }}>Recent Activities</h3>
              <Link
                to="/citizen/tracking"
                style={{ fontSize: "0.88rem", fontWeight: 600 }}
              >
                View All →
              </Link>
            </div>

            {recentActivities.length === 0 ? (
              <p style={{ color: "var(--color-text-secondary)", fontSize: "0.92rem" }}>
                No activity recorded yet.{" "}
                <Link to="/citizen/submit-complaint">File your first complaint</Link>.
              </p>
            ) : (
              <div className="activity-list">
                {recentActivities.map((item) => (
                  <Link key={item.key} to={item.to} className="activity-row">
                    <div className="activity-left">
                      <span
                        className={`activity-dot-badge activity-dot-${item.tone}`}
                        aria-hidden="true"
                      >
                        {item.symbol}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="activity-title">{item.title}</div>
                        <div className="activity-sub">{item.subtitle}</div>
                      </div>
                    </div>
                    <span className="activity-date">
                      {formatShortDate(item.date)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h3 style={{ fontSize: "1.05rem" }}>Recent Complaint Records</h3>
              <Link to="/citizen/tracking" style={{ fontSize: "0.86rem", fontWeight: 600 }}>
                Track all records →
              </Link>
            </div>

            {complaints.length === 0 ? (
              <p style={{ color: "var(--color-text-secondary)", fontSize: "0.92rem" }}>
                You have not submitted any complaints yet.
              </p>
            ) : (
              <div className="table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Complaint No.</th>
                      <th>Incident Title</th>
                      <th>Category</th>
                      <th>Station</th>
                      <th>Status</th>
                      <th>Linked FIR</th>
                      <th>Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {complaints.slice(0, 5).map((item) => (
                      <tr key={item.id}>
                        <td className="mono">{item.complaintNumber}</td>
                        <td>{item.incidentTitle}</td>
                        <td>{item.incidentCategory}</td>
                        <td className="mono">{item.stationCode}</td>
                        <td>
                          <StatusBadge status={item.status} />
                        </td>
                        <td>
                          {item.fir ? (
                            <Link
                              to={`/citizen/tracking?firId=${encodeURIComponent(item.fir.firId)}`}
                              className="mono"
                            >
                              {item.fir.firId}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>{formatDateTime(item.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h3 style={{ fontSize: "1.05rem" }}>FIR Status Summary</h3>
            </div>

            {firs.length === 0 ? (
              <p style={{ color: "var(--color-text-secondary)", fontSize: "0.92rem" }}>
                No FIRs have been registered for your complaints yet.
              </p>
            ) : (
              <div className="table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>FIR ID</th>
                      <th>Title</th>
                      <th>Investigation Status</th>
                      <th>Blockchain Sync</th>
                      <th>Last Updated</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {firs.slice(0, 5).map((fir) => (
                      <tr key={fir.id}>
                        <td className="mono">{fir.firId}</td>
                        <td>{fir.incidentTitle}</td>
                        <td>
                          <StatusBadge status={fir.status} />
                        </td>
                        <td>
                          <StatusBadge status={fir.chainSyncStatus} />
                        </td>
                        <td>{formatDateTime(fir.updatedAt)}</td>
                        <td>
                          <Link
                            to={`/citizen/tracking?firId=${encodeURIComponent(fir.firId)}`}
                            className="btn btn-outline btn-sm"
                          >
                            Track &amp; Verify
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

      <div id="profile" className="card">
        <div className="card-header">
          <div>
            <h3 style={{ fontSize: "1.05rem" }}>Citizen Profile</h3>
            <p style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)" }}>
              Private complainant identity details are stored strictly off-chain in
              PostgreSQL.
            </p>
          </div>
          <StatusBadge status={user?.role || "CITIZEN"} />
        </div>

        <div className="wallet-meta-grid">
          <div>
            <span className="wallet-meta-label">Full Name</span>
            <div>{user?.fullName || "—"}</div>
          </div>
          <div>
            <span className="wallet-meta-label">Email Address</span>
            <div>{user?.email || "—"}</div>
          </div>
          <div>
            <span className="wallet-meta-label">Phone Number</span>
            <div>{user?.phone || "Not provided"}</div>
          </div>
          <div>
            <span className="wallet-meta-label">Account Role</span>
            <div>
              <StatusBadge status={user?.role || "CITIZEN"} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
