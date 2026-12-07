import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useWallet } from "../../context/WalletContext";
import { confirmFirRegistration, registerDirectFir } from "../../services/firApi";
import { executeContractTransaction } from "../../services/blockchainService";
import AlertBanner from "../../components/common/AlertBanner";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import WalletConnectCard from "../../components/blockchain/WalletConnectCard";

const CATEGORIES = [
  "CYBER_FRAUD",
  "THEFT",
  "FRAUD",
  "ASSAULT",
  "MISSING_PERSON",
  "PROPERTY_DISPUTE",
  "HARASSMENT",
  "OTHER",
];

export default function OfficerRegisterFirPage() {
  const { user } = useAuth();
  const officer = user?.officerProfile;
  const { account, isConnected, isCorrectChain } = useWallet();

  const [form, setForm] = useState({
    complainantName: "",
    complainantPhone: "",
    complainantEmail: "",
    complainantAddress: "",
    complainantIdNumber: "",
    incidentTitle: "",
    incidentCategory: "THEFT",
    stationCode: officer?.stationCode || "STN-101",
    incidentLocation: "",
    incidentDate: "",
    incidentDescription: "",
    accusedDetails: "",
    witnessDetails: "",
    notes: "Initial FIR registered directly at police station.",
    evidenceSummary: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [stageMessage, setStageMessage] = useState("");
  const [error, setError] = useState("");
  const [createdFir, setCreatedFir] = useState(null);
  const [pendingRecoveryFirId, setPendingRecoveryFirId] = useState("");

  const walletReady =
    Boolean(officer?.isChainAuthorized) &&
    isConnected &&
    isCorrectChain &&
    Boolean(account && officer?.walletAddress) &&
    account.toLowerCase() === officer.walletAddress.toLowerCase();

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const validateForm = () => {
    if (form.complainantName.trim().length < 2) {
      return "Complainant full name must be at least 2 characters.";
    }
    if (!/^\+?[0-9\s\-()]{7,20}$/.test(form.complainantPhone.trim())) {
      return "Please enter a valid complainant phone number.";
    }
    if (
      form.complainantEmail.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.complainantEmail.trim())
    ) {
      return "Please enter a valid complainant email address.";
    }
    if (form.complainantAddress.trim().length < 5) {
      return "Complainant address must be at least 5 characters.";
    }
    if (form.incidentTitle.trim().length < 3) {
      return "Incident title must be at least 3 characters.";
    }
    if (form.stationCode.trim().length < 2) {
      return "Station code must be at least 2 characters.";
    }
    if (form.incidentLocation.trim().length < 3) {
      return "Incident location must be at least 3 characters.";
    }
    if (!form.incidentDate || Number.isNaN(new Date(form.incidentDate).getTime())) {
      return "Please enter a valid incident date and time.";
    }
    if (form.incidentDescription.trim().length < 10) {
      return "Incident description must be at least 10 characters.";
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setError("");
    setCreatedFir(null);
    setPendingRecoveryFirId("");

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!walletReady) {
      setError(
        "Connect your authorized officer MetaMask wallet on the target network before registering an FIR."
      );
      return;
    }

    setSubmitting(true);
    let generatedFirId = null;

    try {
      setStageMessage("Saving off-chain FIR in PostgreSQL and computing SHA-256 hash...");
      const payload = {
        complainantName: form.complainantName.trim(),
        complainantPhone: form.complainantPhone.trim(),
        complainantAddress: form.complainantAddress.trim(),
        incidentTitle: form.incidentTitle.trim(),
        incidentCategory: form.incidentCategory.trim(),
        stationCode: form.stationCode.trim().toUpperCase(),
        incidentLocation: form.incidentLocation.trim(),
        incidentDate: new Date(form.incidentDate).toISOString(),
        incidentDescription: form.incidentDescription.trim(),
      };
      if (form.complainantEmail.trim()) {
        payload.complainantEmail = form.complainantEmail.trim();
      }
      if (form.complainantIdNumber.trim()) {
        payload.complainantIdNumber = form.complainantIdNumber.trim();
      }
      if (form.accusedDetails.trim()) {
        payload.accusedDetails = form.accusedDetails.trim();
      }
      if (form.witnessDetails.trim()) {
        payload.witnessDetails = form.witnessDetails.trim();
      }
      if (form.notes.trim()) {
        payload.notes = form.notes.trim();
      }
      if (form.evidenceSummary.trim()) {
        payload.evidenceSummary = form.evidenceSummary.trim();
      }

      const prepared = await registerDirectFir(payload);
      generatedFirId = prepared.fir.firId;

      setStageMessage("Awaiting MetaMask signature for FIRManagement.registerFIR...");
      const txResult = await executeContractTransaction(prepared.blockchainPayload);

      setStageMessage("Verifying on-chain receipt and FIRRegistered event...");
      const confirmed = await confirmFirRegistration(
        generatedFirId,
        txResult.txHash
      );

      setCreatedFir(confirmed);
      setForm((prev) => ({
        ...prev,
        complainantName: "",
        complainantPhone: "",
        complainantEmail: "",
        complainantAddress: "",
        complainantIdNumber: "",
        incidentTitle: "",
        incidentLocation: "",
        incidentDate: "",
        incidentDescription: "",
        accusedDetails: "",
        witnessDetails: "",
        evidenceSummary: "",
      }));
    } catch (err) {
      if (generatedFirId) {
        setPendingRecoveryFirId(generatedFirId);
        setError(
          `Off-chain FIR ${generatedFirId} was saved, but MetaMask/on-chain confirmation did not finish: ${err?.message}. Open the FIR record to complete on-chain registration.`
        );
      } else {
        setError(err?.message || "Failed to register FIR.");
      }
    } finally {
      setSubmitting(false);
      setStageMessage("");
    }
  };

  return (
    <>
      <WalletConnectCard expectedWalletAddress={officer?.walletAddress || null} />

      <div className="card">
        <div className="card-header">
          <div>
            <h3 style={{ fontSize: "1.08rem" }}>Register New FIR (Direct Intake)</h3>
            <p style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)" }}>
              Sensitive complainant details stay off-chain in PostgreSQL; only the FIR ID
              and canonical SHA-256 hash are anchored on-chain via MetaMask.
            </p>
          </div>
          <Link to="/officer/firs" className="btn btn-outline btn-sm">
            View All FIRs
          </Link>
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

        {createdFir && (
          <div style={{ marginBottom: "1rem" }}>
            <AlertBanner
              variant="success"
              message={`FIR ${createdFir.firId} registered and confirmed on-chain (Tx: ${createdFir.registerTxHash}).`}
              onDismiss={() => setCreatedFir(null)}
            />
            <div style={{ marginTop: "0.5rem" }}>
              <Link
                to={`/officer/firs/${encodeURIComponent(createdFir.firId)}`}
                className="btn btn-outline btn-sm"
              >
                Manage FIR {createdFir.firId} →
              </Link>
            </div>
          </div>
        )}

        {submitting && stageMessage && (
          <div style={{ marginBottom: "1rem" }}>
            <LoadingSpinner label={stageMessage} />
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="form-grid">
          <div className="form-field">
            <label htmlFor="fir-comp-name" className="form-label">
              Complainant Full Name *
            </label>
            <input
              id="fir-comp-name"
              name="complainantName"
              type="text"
              className="form-input"
              value={form.complainantName}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="fir-comp-phone" className="form-label">
              Complainant Phone *
            </label>
            <input
              id="fir-comp-phone"
              name="complainantPhone"
              type="tel"
              className="form-input"
              placeholder="+919876543210"
              value={form.complainantPhone}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="fir-comp-email" className="form-label">
              Complainant Email (Optional)
            </label>
            <input
              id="fir-comp-email"
              name="complainantEmail"
              type="email"
              className="form-input"
              value={form.complainantEmail}
              onChange={handleChange}
              disabled={submitting}
            />
          </div>

          <div className="form-field">
            <label htmlFor="fir-comp-id" className="form-label">
              ID Reference (Optional, Off-Chain Only)
            </label>
            <input
              id="fir-comp-id"
              name="complainantIdNumber"
              type="text"
              className="form-input"
              value={form.complainantIdNumber}
              onChange={handleChange}
              disabled={submitting}
            />
          </div>

          <div className="form-field full-width">
            <label htmlFor="fir-comp-addr" className="form-label">
              Complainant Address *
            </label>
            <input
              id="fir-comp-addr"
              name="complainantAddress"
              type="text"
              className="form-input"
              value={form.complainantAddress}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field full-width">
            <label htmlFor="fir-title" className="form-label">
              Incident Title *
            </label>
            <input
              id="fir-title"
              name="incidentTitle"
              type="text"
              className="form-input"
              value={form.incidentTitle}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="fir-category" className="form-label">
              Incident Category *
            </label>
            <select
              id="fir-category"
              name="incidentCategory"
              className="form-select"
              value={form.incidentCategory}
              onChange={handleChange}
              disabled={submitting}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="fir-station" className="form-label">
              Station Code *
            </label>
            <input
              id="fir-station"
              name="stationCode"
              type="text"
              className="form-input"
              value={form.stationCode}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="fir-location" className="form-label">
              Incident Location *
            </label>
            <input
              id="fir-location"
              name="incidentLocation"
              type="text"
              className="form-input"
              value={form.incidentLocation}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="fir-date" className="form-label">
              Incident Date &amp; Time *
            </label>
            <input
              id="fir-date"
              name="incidentDate"
              type="datetime-local"
              className="form-input"
              value={form.incidentDate}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field full-width">
            <label htmlFor="fir-desc" className="form-label">
              Incident Description *
            </label>
            <textarea
              id="fir-desc"
              name="incidentDescription"
              className="form-textarea"
              value={form.incidentDescription}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="fir-accused" className="form-label">
              Accused Details (Optional)
            </label>
            <textarea
              id="fir-accused"
              name="accusedDetails"
              className="form-textarea"
              value={form.accusedDetails}
              onChange={handleChange}
              disabled={submitting}
            />
          </div>

          <div className="form-field">
            <label htmlFor="fir-witness" className="form-label">
              Witness Details (Optional)
            </label>
            <textarea
              id="fir-witness"
              name="witnessDetails"
              className="form-textarea"
              value={form.witnessDetails}
              onChange={handleChange}
              disabled={submitting}
            />
          </div>

          <div className="form-field">
            <label htmlFor="fir-notes" className="form-label">
              Initial Registration Notes
            </label>
            <input
              id="fir-notes"
              name="notes"
              type="text"
              className="form-input"
              value={form.notes}
              onChange={handleChange}
              disabled={submitting}
            />
          </div>

          <div className="form-field">
            <label htmlFor="fir-evidence" className="form-label">
              Initial Evidence Summary (Optional)
            </label>
            <input
              id="fir-evidence"
              name="evidenceSummary"
              type="text"
              className="form-input"
              value={form.evidenceSummary}
              onChange={handleChange}
              disabled={submitting}
            />
          </div>

          <div className="form-field full-width" style={{ flexDirection: "row", gap: "0.75rem" }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !walletReady}
            >
              {submitting ? "Signing & Registering..." : "Register FIR & Sign in MetaMask"}
            </button>
            <Link to="/officer" className="btn btn-outline">
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </>
  );
}
