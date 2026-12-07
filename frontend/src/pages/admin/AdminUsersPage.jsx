import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { fetchAllUsers, updateUserStatus } from "../../services/adminApi";
import AlertBanner from "../../components/common/AlertBanner";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import StatusBadge from "../../components/common/StatusBadge";

function formatDate(dateStr) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function AdminUsersPage() {
  const { user: currentAdmin } = useAuth();

  const [users, setUsers] = useState([]);
  const [roleFilter, setRoleFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState("");
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (roleFilter) params.role = roleFilter;
      if (activeFilter !== "") params.isActive = activeFilter;
      if (appliedSearch) params.search = appliedSearch;

      const list = await fetchAllUsers(params);
      setUsers(list);
    } catch (err) {
      setError(err?.message || "Failed to load registered users.");
    } finally {
      setLoading(false);
    }
  }, [roleFilter, activeFilter, appliedSearch]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setAppliedSearch(searchTerm.trim());
  };

  const handleResetFilters = () => {
    setRoleFilter("");
    setActiveFilter("");
    setSearchTerm("");
    setAppliedSearch("");
  };

  const handleToggleStatus = async (targetUser) => {
    if (busyUserId) return;
    setError("");
    setSuccessMessage("");
    setBusyUserId(targetUser.id);

    try {
      const nextState = !targetUser.isActive;
      const updated = await updateUserStatus(targetUser.id, nextState);
      setUsers((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setSuccessMessage(
        `${updated.fullName} (${updated.email}) has been ${
          updated.isActive ? "activated" : "deactivated"
        }.`
      );
    } catch (err) {
      setError(err?.message || "Unable to update user account status.");
    } finally {
      setBusyUserId("");
    }
  };

  return (
    <>
      <div className="page-header-row">
        <div>
          <h1 className="page-title">User Management</h1>
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-secondary)" }}>
            Search registered accounts, filter by role or status, and activate or
            deactivate access.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={loadUsers}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      <div className="card">
        <form onSubmit={handleSearchSubmit} className="lookup-bar" style={{ marginBottom: "1rem" }}>
          <input
            type="text"
            className="form-input"
            placeholder="Search by name or email..."
            aria-label="Search users"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          <select
            className="form-select"
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            style={{ maxWidth: "200px" }}
          >
            <option value="">All Roles</option>
            <option value="CITIZEN">CITIZEN</option>
            <option value="POLICE_OFFICER">POLICE OFFICER</option>
            <option value="ADMIN">ADMIN</option>
          </select>

          <select
            className="form-select"
            aria-label="Filter by account status"
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value)}
            style={{ maxWidth: "180px" }}
          >
            <option value="">All Statuses</option>
            <option value="true">Active Only</option>
            <option value="false">Inactive Only</option>
          </select>

          <button type="submit" className="btn btn-primary" disabled={loading}>
            Search
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={handleResetFilters}
            disabled={loading}
          >
            Reset
          </button>
        </form>

        {error && (
          <div style={{ marginBottom: "1rem" }}>
            <AlertBanner
              variant="error"
              message={error}
              onDismiss={() => setError("")}
            />
          </div>
        )}

        {successMessage && (
          <div style={{ marginBottom: "1rem" }}>
            <AlertBanner
              variant="success"
              message={successMessage}
              onDismiss={() => setSuccessMessage("")}
            />
          </div>
        )}

        {loading ? (
          <LoadingSpinner label="Loading registered users from PostgreSQL..." />
        ) : users.length === 0 ? (
          <p style={{ color: "var(--color-text-secondary)", fontSize: "0.92rem" }}>
            No users match the selected filters.
          </p>
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Role</th>
                  <th>Officer Info</th>
                  <th>Account Status</th>
                  <th>Joined</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = currentAdmin?.id === u.id;
                  const isBusy = busyUserId === u.id;
                  return (
                    <tr key={u.id}>
                      <td style={{ fontWeight: 600 }}>{u.fullName}</td>
                      <td>{u.email}</td>
                      <td>{u.phone || "—"}</td>
                      <td>
                        <StatusBadge status={u.role} />
                      </td>
                      <td>
                        {u.officerProfile ? (
                          <span className="mono" style={{ fontSize: "0.82rem" }}>
                            {u.officerProfile.badgeNumber} ({u.officerProfile.stationCode})
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            u.isActive ? "badge-success" : "badge-danger"
                          }`}
                        >
                          {u.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>{formatDate(u.createdAt)}</td>
                      <td>
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            u.isActive ? "btn-danger" : "btn-success"
                          }`}
                          onClick={() => handleToggleStatus(u)}
                          disabled={isSelf || Boolean(busyUserId)}
                          title={
                            isSelf
                              ? "Administrators cannot deactivate their own account"
                              : undefined
                          }
                        >
                          {isBusy
                            ? "Updating..."
                            : u.isActive
                            ? "Deactivate"
                            : "Activate"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
