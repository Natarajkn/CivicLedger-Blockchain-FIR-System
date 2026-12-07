import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchAllFirs } from "../../services/firApi";
import AlertBanner from "../../components/common/AlertBanner";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import StatusBadge from "../../components/common/StatusBadge";

function formatDate(dateStr) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleString();
}

export default function OfficerFirsPage() {
  const [firs, setFirs] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [stationFilter, setStationFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadFirs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (stationFilter.trim()) params.stationCode = stationFilter.trim().toUpperCase();
      const data = await fetchAllFirs(params);
      setFirs(data);
    } catch (err) {
      setError(err?.message || "Failed to load FIR records.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, stationFilter]);

  useEffect(() => {
    loadFirs();
  }, [loadFirs]);

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 style={{ fontSize: "1.08rem" }}>FIR Records Directory</h3>
          <p style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)" }}>
            Inspect registered FIRs, advance investigation statuses, and anchor closures on-chain.
          </p>
        </div>
        <Link to="/officer/register-fir" className="btn btn-primary btn-sm">
          + Register FIR
        </Link>
      </div>

      <div className="lookup-bar" style={{ marginBottom: "1rem" }}>
        <select
          className="form-select"
          aria-label="Filter FIRs by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ maxWidth: "240px" }}
        >
          <option value="">All Statuses</option>
          <option value="REGISTERED">REGISTERED</option>
          <option value="UNDER_REVIEW">UNDER REVIEW</option>
          <option value="INVESTIGATION_IN_PROGRESS">INVESTIGATION IN PROGRESS</option>
          <option value="EVIDENCE_COLLECTED">EVIDENCE COLLECTED</option>
          <option value="CHARGESHEET_FILED">CHARGESHEET FILED</option>
          <option value="CLOSED">CLOSED</option>
        </select>

        <input
          type="text"
          className="form-input"
          placeholder="Station code (e.g., STN-101)"
          aria-label="Filter FIRs by station"
          value={stationFilter}
          onChange={(e) => setStationFilter(e.target.value)}
          style={{ maxWidth: "240px" }}
        />

        <button
          type="button"
          className="btn btn-outline"
          onClick={loadFirs}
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

      {loading ? (
        <LoadingSpinner label="Loading FIR records..." />
      ) : firs.length === 0 ? (
        <p style={{ color: "var(--color-text-secondary)", fontSize: "0.92rem" }}>
          No FIR records found for the current filters.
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
                <th>Updated</th>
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
                  <td>{formatDate(fir.updatedAt)}</td>
                  <td>
                    <Link
                      to={`/officer/firs/${encodeURIComponent(fir.firId)}`}
                      className="btn btn-navy btn-sm"
                    >
                      Manage FIR
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
