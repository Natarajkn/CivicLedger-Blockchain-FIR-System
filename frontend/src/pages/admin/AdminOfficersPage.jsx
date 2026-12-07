import { useCallback, useEffect, useState } from "react";
import { ethers } from "ethers";
import {
  authorizeOfficer,
  createOfficer,
  fetchAllOfficers,
  revokeOfficer,
} from "../../services/adminApi";
import {
  executeContractTransaction,
  getOnChainAdmin,
} from "../../services/blockchainService";
import { useWallet } from "../../context/WalletContext";
import AlertBanner from "../../components/common/AlertBanner";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import StatusBadge from "../../components/common/StatusBadge";
import WalletConnectCard from "../../components/blockchain/WalletConnectCard";

export default function AdminOfficersPage() {
  const { account, isConnected, isCorrectChain } = useWallet();

  const [officers, setOfficers] = useState([]);
  const [onChainAdmin, setOnChainAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    phone: "",
    badgeNumber: "",
    rank: "Inspector",
    stationName: "",
    stationCode: "",
    walletAddress: "",
  });

  const [creating, setCreating] = useState(false);
  const [busyOfficerId, setBusyOfficerId] = useState("");
  const [txStage, setTxStage] = useState("");

  const loadOfficers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await fetchAllOfficers();
      setOfficers(list);

      try {
        const contractAdmin = await getOnChainAdmin();
        setOnChainAdmin(contractAdmin);
      } catch {
        setOnChainAdmin(null);
      }
    } catch (err) {
      setError(err?.message || "Failed to load police officer accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOfficers();
  }, [loadOfficers]);

  const adminWalletReady =
    isConnected &&
    isCorrectChain &&
    (!onChainAdmin ||
      (account && account.toLowerCase() === onChainAdmin.toLowerCase()));

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const validateCreateForm = () => {
    if (form.fullName.trim().length < 2) {
      return "Officer full name must be at least 2 characters.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return "Please enter a valid officer email address.";
    }
    if (
      form.password.length < 8 ||
      !/[a-zA-Z]/.test(form.password) ||
      !/[0-9]/.test(form.password)
    ) {
      return "Password must be at least 8 characters and include letters and numbers.";
    }
    if (form.badgeNumber.trim().length < 2) {
      return "Badge number must be at least 2 characters.";
    }
    if (form.rank.trim().length < 2) {
      return "Rank is required.";
    }
    if (form.stationName.trim().length < 2) {
      return "Station name is required.";
    }
    if (form.stationCode.trim().length < 2) {
      return "Station code is required.";
    }
    if (!ethers.isAddress(form.walletAddress.trim())) {
      return "Please enter a valid Ethereum wallet address (0x...).";
    }
    return null;
  };

  const handleCreateOfficer = async (e) => {
    e.preventDefault();
    if (creating) return;

    setError("");
    setSuccessMessage("");

    const validationError = validateCreateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setCreating(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        password: form.password,
        badgeNumber: form.badgeNumber.trim(),
        rank: form.rank.trim(),
        stationName: form.stationName.trim(),
        stationCode: form.stationCode.trim().toUpperCase(),
        walletAddress: ethers.getAddress(form.walletAddress.trim()),
      };
      if (form.phone.trim()) {
        payload.phone = form.phone.trim();
      }

      const created = await createOfficer(payload);
      setSuccessMessage(
        `Officer account created for ${created.fullName} (${created.officerProfile.badgeNumber}). Authorize their wallet on-chain below.`
      );
      setForm({
        fullName: "",
        email: "",
        password: "",
        phone: "",
        badgeNumber: "",
        rank: "Inspector",
        stationName: "",
        stationCode: "",
        walletAddress: "",
      });
      await loadOfficers();
    } catch (err) {
      setError(err?.message || "Failed to create police officer account.");
    } finally {
      setCreating(false);
    }
  };

  const handleAuthorizeOfficer = async (officer) => {
    if (busyOfficerId) return;
    setError("");
    setSuccessMessage("");

    if (!adminWalletReady) {
      setError(
        "Connect the smart contract Admin MetaMask wallet on the target network to authorize an officer."
      );
      return;
    }

    setBusyOfficerId(officer.id);
    try {
      setTxStage(`Awaiting MetaMask signature to authorize ${officer.badgeNumber}...`);
      const txResult = await executeContractTransaction({
        method: "authorizeOfficer",
        args: [officer.walletAddress],
        expectedSigner: onChainAdmin,
      });

      setTxStage("Syncing on-chain authorization with PostgreSQL...");
      const updated = await authorizeOfficer(officer.id, txResult.txHash);
      setOfficers((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setSuccessMessage(
        `Officer ${updated.badgeNumber} authorized on-chain and in database (Tx: ${txResult.txHash}).`
      );
    } catch (err) {
      setError(err?.message || "Failed to authorize officer.");
    } finally {
      setBusyOfficerId("");
      setTxStage("");
    }
  };

  const handleRevokeOfficer = async (officer) => {
    if (busyOfficerId) return;
    setError("");
    setSuccessMessage("");

    if (!adminWalletReady) {
      setError(
        "Connect the smart contract Admin MetaMask wallet on the target network to revoke an officer."
      );
      return;
    }

    setBusyOfficerId(officer.id);
    try {
      setTxStage(`Awaiting MetaMask signature to revoke ${officer.badgeNumber}...`);
      const txResult = await executeContractTransaction({
        method: "revokeOfficer",
        args: [officer.walletAddress],
        expectedSigner: onChainAdmin,
      });

      setTxStage("Syncing on-chain revocation with PostgreSQL...");
      const updated = await revokeOfficer(officer.id, txResult.txHash);
      setOfficers((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setSuccessMessage(
        `Officer ${updated.badgeNumber} revoked on-chain and in database (Tx: ${txResult.txHash}).`
      );
    } catch (err) {
      setError(err?.message || "Failed to revoke officer.");
    } finally {
      setBusyOfficerId("");
      setTxStage("");
    }
  };

  return (
    <>
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Police Officer Management</h1>
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-secondary)" }}>
            Provision officer accounts and authorize or revoke their public MetaMask
            wallets via FIRManagement.sol.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={loadOfficers}
          disabled={loading}
        >
          Refresh List
        </button>
      </div>

      <WalletConnectCard expectedWalletAddress={onChainAdmin} />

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

      {busyOfficerId && txStage && (
        <div className="card">
          <LoadingSpinner label={txStage} />
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h3 style={{ fontSize: "1.06rem" }}>Provision Police Officer Account</h3>
            <p style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)" }}>
              Only the officer&apos;s public Ethereum wallet address is stored. Private
              keys never leave MetaMask.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateOfficer} noValidate className="form-grid">
          <div className="form-field">
            <label htmlFor="off-fullname" className="form-label">
              Full Name *
            </label>
            <input
              id="off-fullname"
              name="fullName"
              type="text"
              className="form-input"
              placeholder="e.g., Inspector Meera"
              value={form.fullName}
              onChange={handleChange}
              disabled={creating}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="off-email" className="form-label">
              Email Address *
            </label>
            <input
              id="off-email"
              name="email"
              type="email"
              className="form-input"
              placeholder="officer@police.gov"
              value={form.email}
              onChange={handleChange}
              disabled={creating}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="off-password" className="form-label">
              Temporary Password *
            </label>
            <input
              id="off-password"
              name="password"
              type="password"
              className="form-input"
              placeholder="Min 8 chars, letter + digit"
              value={form.password}
              onChange={handleChange}
              disabled={creating}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="off-phone" className="form-label">
              Phone Number (Optional)
            </label>
            <input
              id="off-phone"
              name="phone"
              type="tel"
              className="form-input"
              placeholder="+919876543210"
              value={form.phone}
              onChange={handleChange}
              disabled={creating}
            />
          </div>

          <div className="form-field">
            <label htmlFor="off-badge" className="form-label">
              Badge Number *
            </label>
            <input
              id="off-badge"
              name="badgeNumber"
              type="text"
              className="form-input"
              placeholder="BADGE-101"
              value={form.badgeNumber}
              onChange={handleChange}
              disabled={creating}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="off-rank" className="form-label">
              Rank *
            </label>
            <input
              id="off-rank"
              name="rank"
              type="text"
              className="form-input"
              value={form.rank}
              onChange={handleChange}
              disabled={creating}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="off-station-name" className="form-label">
              Police Station Name *
            </label>
            <input
              id="off-station-name"
              name="stationName"
              type="text"
              className="form-input"
              placeholder="Central Police Station"
              value={form.stationName}
              onChange={handleChange}
              disabled={creating}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="off-station-code" className="form-label">
              Station Code *
            </label>
            <input
              id="off-station-code"
              name="stationCode"
              type="text"
              className="form-input"
              placeholder="STN-101"
              value={form.stationCode}
              onChange={handleChange}
              disabled={creating}
              required
            />
          </div>

          <div className="form-field full-width">
            <label htmlFor="off-wallet" className="form-label">
              Officer Public MetaMask Wallet Address *
            </label>
            <input
              id="off-wallet"
              name="walletAddress"
              type="text"
              className="form-input mono"
              placeholder="0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
              value={form.walletAddress}
              onChange={handleChange}
              disabled={creating}
              required
            />
          </div>

          <div className="form-field full-width">
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? "Creating Officer..." : "Create Officer Account"}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 style={{ fontSize: "1.06rem" }}>
            Registered Police Officers ({officers.length})
          </h3>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading police officers..." />
        ) : officers.length === 0 ? (
          <p style={{ color: "var(--color-text-secondary)", fontSize: "0.92rem" }}>
            No police officers have been provisioned yet.
          </p>
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Officer</th>
                  <th>Badge &amp; Rank</th>
                  <th>Station</th>
                  <th>Wallet Address</th>
                  <th>Status</th>
                  <th>Last Chain Tx</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {officers.map((off) => {
                  const isBusy = busyOfficerId === off.id;
                  const lastTx = off.isChainAuthorized
                    ? off.authorizedTxHash
                    : off.revokedTxHash;
                  return (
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
                      <td className="mono" style={{ maxWidth: "170px" }}>
                        {lastTx ? `${lastTx.slice(0, 12)}...` : "—"}
                      </td>
                      <td>
                        {off.isChainAuthorized ? (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleRevokeOfficer(off)}
                            disabled={Boolean(busyOfficerId) || !adminWalletReady}
                          >
                            {isBusy ? "Revoking..." : "Revoke Officer"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            onClick={() => handleAuthorizeOfficer(off)}
                            disabled={Boolean(busyOfficerId) || !adminWalletReady}
                          >
                            {isBusy ? "Authorizing..." : "Authorize Officer"}
                          </button>
                        )}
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
