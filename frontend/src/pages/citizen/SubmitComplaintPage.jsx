import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { submitComplaint } from "../../services/complaintApi";
import AlertBanner from "../../components/common/AlertBanner";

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

function ShieldCheckVisual() {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2L4 5v6c0 5.5 3.4 10.6 8 12 4.6-1.4 8-6.5 8-12V5l-8-3z" />
      <polyline points="9 12 11.5 14.5 16 9.5" />
    </svg>
  );
}

function SearchPinIcon() {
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

export default function SubmitComplaintPage() {
  const { user } = useAuth();

  const [form, setForm] = useState({
    complainantName: user?.fullName || "",
    complainantPhone: user?.phone || "",
    complainantEmail: user?.email || "",
    complainantAddress: "",
    complainantIdNumber: "",
    incidentTitle: "",
    incidentCategory: "CYBER_FRAUD",
    stationCode: "STN-101",
    incidentLocation: "",
    incidentDate: "",
    incidentDescription: "",
    accusedDetails: "",
    witnessDetails: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdComplaint, setCreatedComplaint] = useState(null);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const validateForm = () => {
    if (form.complainantName.trim().length < 2) {
      return "Complainant full name must be at least 2 characters.";
    }
    if (!/^\+?[0-9\s\-()]{7,20}$/.test(form.complainantPhone.trim())) {
      return "Please enter a valid complainant phone number (7–20 digits).";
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
      return "Please provide a valid incident date and time.";
    }
    if (form.incidentDescription.trim().length < 10) {
      return "Incident description must be at least 10 characters.";
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setCreatedComplaint(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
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

      const complaint = await submitComplaint(payload);
      setCreatedComplaint(complaint);
      setForm((prev) => ({
        ...prev,
        incidentTitle: "",
        incidentLocation: "",
        incidentDate: "",
        incidentDescription: "",
        accusedDetails: "",
        witnessDetails: "",
      }));
    } catch (err) {
      setError(err?.message || "Failed to submit complaint.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="page-header-row">
        <div>
          <h1 className="page-title">File a New Complaint</h1>
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-secondary)" }}>
            Submit incident and complainant details securely off-chain for police review.
          </p>
        </div>
        <Link to="/citizen/tracking" className="btn btn-outline btn-sm">
          View My FIRs &amp; Complaints
        </Link>
      </div>

      <div className="split-form-grid">
        <div className="card">
          <h2 className="form-section-title">Incident Details</h2>

          {error && (
            <div style={{ marginBottom: "1rem" }}>
              <AlertBanner variant="error" message={error} onDismiss={() => setError("")} />
            </div>
          )}

          {createdComplaint && (
            <div style={{ marginBottom: "1rem" }}>
              <AlertBanner
                variant="success"
                message={`Complaint ${createdComplaint.complaintNumber} submitted successfully (${createdComplaint.status}). You can track review progress on the My FIRs page.`}
                onDismiss={() => setCreatedComplaint(null)}
              />
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="form-grid">
            <div className="form-field">
              <label htmlFor="cmp-category" className="form-label">
                Incident Type *
              </label>
              <select
                id="cmp-category"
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
              <label htmlFor="cmp-station" className="form-label">
                Police Station Code *
              </label>
              <input
                id="cmp-station"
                name="stationCode"
                type="text"
                className="form-input"
                placeholder="STN-101"
                value={form.stationCode}
                onChange={handleChange}
                disabled={submitting}
                required
              />
            </div>

            <div className="form-field full-width">
              <label htmlFor="cmp-title" className="form-label">
                Incident Title *
              </label>
              <input
                id="cmp-title"
                name="incidentTitle"
                type="text"
                className="form-input"
                placeholder="Brief summary of the incident"
                value={form.incidentTitle}
                onChange={handleChange}
                disabled={submitting}
                required
              />
            </div>

            <div className="form-field full-width">
              <label htmlFor="cmp-desc" className="form-label">
                Detailed Incident Description *
              </label>
              <textarea
                id="cmp-desc"
                name="incidentDescription"
                className="form-textarea"
                placeholder="Describe the incident..."
                value={form.incidentDescription}
                onChange={handleChange}
                disabled={submitting}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="cmp-location" className="form-label">
                Incident Location *
              </label>
              <div className="input-icon-wrap">
                <span className="input-icon-prefix">
                  <SearchPinIcon />
                </span>
                <input
                  id="cmp-location"
                  name="incidentLocation"
                  type="text"
                  className="form-input input-with-icon"
                  placeholder="Enter location"
                  value={form.incidentLocation}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="cmp-date" className="form-label">
                Incident Date &amp; Time *
              </label>
              <input
                id="cmp-date"
                name="incidentDate"
                type="datetime-local"
                className="form-input"
                value={form.incidentDate}
                onChange={handleChange}
                disabled={submitting}
                required
              />
            </div>

            <div className="form-subsection-label">Complainant Information (Off-Chain)</div>

            <div className="form-field">
              <label htmlFor="cmp-name" className="form-label">
                Complainant Full Name *
              </label>
              <input
                id="cmp-name"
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
              <label htmlFor="cmp-phone" className="form-label">
                Complainant Phone *
              </label>
              <input
                id="cmp-phone"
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
              <label htmlFor="cmp-email" className="form-label">
                Complainant Email
              </label>
              <input
                id="cmp-email"
                name="complainantEmail"
                type="email"
                className="form-input"
                value={form.complainantEmail}
                onChange={handleChange}
                disabled={submitting}
              />
            </div>

            <div className="form-field">
              <label htmlFor="cmp-idnum" className="form-label">
                Government ID Reference (Optional, Off-Chain Only)
              </label>
              <input
                id="cmp-idnum"
                name="complainantIdNumber"
                type="text"
                className="form-input"
                placeholder="Optional ID reference"
                value={form.complainantIdNumber}
                onChange={handleChange}
                disabled={submitting}
              />
            </div>

            <div className="form-field full-width">
              <label htmlFor="cmp-address" className="form-label">
                Residential Address *
              </label>
              <input
                id="cmp-address"
                name="complainantAddress"
                type="text"
                className="form-input"
                placeholder="Street, city, postal code"
                value={form.complainantAddress}
                onChange={handleChange}
                disabled={submitting}
                required
              />
            </div>

            <div className="form-subsection-label">Additional Details (Optional)</div>

            <div className="form-field">
              <label htmlFor="cmp-accused" className="form-label">
                Suspect / Accused Details (Optional)
              </label>
              <textarea
                id="cmp-accused"
                name="accusedDetails"
                className="form-textarea"
                placeholder="Any known identifiers or description"
                value={form.accusedDetails}
                onChange={handleChange}
                disabled={submitting}
              />
            </div>

            <div className="form-field">
              <label htmlFor="cmp-witness" className="form-label">
                Witness Details (Optional)
              </label>
              <textarea
                id="cmp-witness"
                name="witnessDetails"
                className="form-textarea"
                placeholder="Names or contact notes for witnesses"
                value={form.witnessDetails}
                onChange={handleChange}
                disabled={submitting}
              />
            </div>

            <div
              className="form-field full-width"
              style={{ flexDirection: "row", gap: "0.75rem", flexWrap: "wrap" }}
            >
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
                style={{ flex: "1 1 220px" }}
              >
                {submitting ? "Submitting Complaint..." : "Submit Complaint"}
              </button>
              <Link to="/citizen" className="btn btn-outline">
                Cancel
              </Link>
            </div>
          </form>
        </div>

        <aside className="security-shield-panel" aria-label="Blockchain privacy assurance">
          <div className="security-shield-icon">
            <ShieldCheckVisual />
          </div>
          <div className="security-shield-title">
            Your complaint will be securely recorded on blockchain.
          </div>
          <p className="security-shield-note">
            All sensitive complainant identity, phone, and residential details stay
            strictly off-chain in PostgreSQL. Once an authorized police officer converts
            your complaint into an FIR, a tamper-evident canonical SHA-256 digest is
            anchored on-chain.
          </p>
        </aside>
      </div>
    </>
  );
}
