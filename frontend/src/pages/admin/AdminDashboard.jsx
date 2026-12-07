import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchAllOfficers, fetchSystemStats } from "../../services/adminApi";
import { getOnChainAdmin } from "../../services/blockchainService";
import AlertBanner from "../../components/common/AlertBanner";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import StatCard from "../../components/common/StatCard";
import StatusBadge, { formatStatusLabel } from "../../components/common/StatusBadge";
import WalletConnectCard from "../../components/blockchain/WalletConnectCard";

function AdminIcon({ type }) {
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
    case "users":
      return (
        <svg {...props}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "citizens":
      return (
        <svg {...props}>
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      );
    case "officers":
      return (
        <svg {...props}>
          <path d="M12 2L4 5v6c0 5.5 3.4 10.6 8 12 4.6-1.4 8-6.5 8-12V5l-8-3z" />
          <polyline points="9 12 11 14 15 10" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="12" y2="17" />
        </svg>
      );
  }
}

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [officers, setOfficers] = useState([]);
  const [onChainAdmin, setOnChainAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [statsData, officersData] = await Promise.all([
        fetchSystemStats(),
        fetchAllOfficers(),
      ]);
      setStats(statsData);
      setOfficers(officersData);

      try {
        const contractAdmin = await getOnChainAdmin();
        setOnChainAdmin(contractAdmin);
      } catch {
        setOnChainAdmin(null);
      }
    } catch (err) {
      setError(err?.message || "Failed to load system statistics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  return (
    <>
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Admin Dashboard</h1>
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-secondary)" }}>
            Live PostgreSQL metrics, police officer authorization overview, and user
            governance.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
          <Link to="/admin/officers" className="btn btn-primary btn-sm">
            Manage Officers
          </Link>
          <Link to="/admin/users" className="btn btn-outline btn-sm">
            Manage Users
          </Link>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={loadOverview}
            disabled={loading}
          >
            Refresh
          </button>
        </div>
      </div>

      <WalletConnectCard expectedWalletAddress={onChainAdmin} />

      {error && (
        <AlertBanner
          variant="error"
          message={error}
          onDismiss={() => setError("")}
        />
      )}

      {loading ? (
        <div className="card">
          <LoadingSpinner label="Loading live PostgreSQL system statistics..." />
        </div>
      ) : stats ? (
        <>
          <div className="stats-grid">
            <StatCard
              accent="blue"
              icon={<AdminIcon type="users" />}
              label="Total Users"
              value={stats.users.total}
              meta={`${stats.users.active} active • ${stats.users.inactive} inactive`}
            />
            <StatCard
              accent="green"
              icon={<AdminIcon type="citizens" />}
              label="Citizens"
              value={stats.users.byRole.CITIZEN}
              meta={`${stats.users.byRole.ADMIN} admin accounts`}
            />
            <StatCard
              accent="amber"
              icon={<AdminIcon type="officers" />}
              label="Police Officers"
              value={stats.officers.total}
              meta={`${stats.officers.authorized} authorized • ${stats.officers.unauthorized} pending/revoked`}
            />
            <StatCard
              accent="purple"
              icon={<AdminIcon type="firs" />}
              label="Total FIRs"
              value={stats.firs.total}
              meta={`${stats.firs.active} active • ${stats.firs.closed} closed`}
            />
          </div>

          <div className="form-grid">
            <div className="card">
              <div className="card-header">
                <h3 style={{ fontSize: "1.05rem" }}>Complaint Pipeline</h3>
                <span className="badge badge-info">
                  Total: {stats.complaints.total}
                </span>
              </div>
              <div className="verification-grid">
                {Object.entries(stats.complaints.byStatus).map(([key, count]) => (
                  <div key={key} className="verification-item">
                    <span className="wallet-meta-label">
                      {formatStatusLabel(key)}
                    </span>
                    <div style={{ fontSize: "1.25rem", fontWeight: 700 }}>{count}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h3 style={{ fontSize: "1.05rem" }}>
                  FIR Lifecycle &amp; Blockchain Sync
                </h3>
                <span className="badge badge-success">
                  Confirmed: {stats.firs.confirmedChainSync}
                </span>
              </div>
              <div className="verification-grid">
                {Object.entries(stats.firs.byStatus).map(([key, count]) => (
                  <div key={key} className="verification-item">
                    <span className="wallet-meta-label">
                      {formatStatusLabel(key)}
                    </span>
                    <div style={{ fontSize: "1.2rem", fontWeight: 700 }}>{count}</div>
                  </div>
                ))}
              </div>
              <div
                style={{
                  marginTop: "0.75rem",
                  fontSize: "0.84rem",
                  color: "var(--color-text-secondary)",
                }}
              >
                Pending On-Chain Sync:{" "}
                <strong>{stats.firs.pendingChainSync}</strong>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 style={{ fontSize: "1.05rem" }}>
                Police Officers Overview ({officers.length})
              </h3>
              <Link to="/admin/officers" style={{ fontSize: "0.86rem", fontWeight: 600 }}>
                Authorize / Provision Officers →
              </Link>
            </div>

            {officers.length === 0 ? (
              <p style={{ color: "var(--color-text-secondary)", fontSize: "0.9rem" }}>
                No police officer profiles registered yet.
              </p>
            ) : (
              <div className="table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Officer</th>
                      <th>Badge &amp; Rank</th>
                      <th>Station</th>
                      <th>MetaMask Wallet</th>
                      <th>Chain Authorization</th>
                    </tr>
                  </thead>
                  <tbody>
                    {officers.slice(0, 6).map((off) => (
                      <tr key={off.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {off.user?.fullName || "—"}
                          </div>
                          <div style={{ fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
                            {off.user?.email}
                          </div>
                        </td>
                        <td>
                          {off.rank} • <span className="mono">{off.badgeNumber}</span>
                        </td>
                        <td>
                          {off.stationName} (<span className="mono">{off.stationCode}</span>)
                        </td>
                        <td className="mono">{off.walletAddress}</td>
                        <td>
                          <StatusBadge
                            status={off.isChainAuthorized ? "CONFIRMED" : "PENDING"}
                            label={off.isChainAuthorized ? "Authorized" : "Unauthorized"}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </>
  );
}
