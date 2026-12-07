import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AlertBanner from "../components/common/AlertBanner";

export default function RegisterPage() {
  const { isAuthenticated, user, register, getRoleDashboardPath } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (isAuthenticated && user) {
    return <Navigate to={getRoleDashboardPath(user.role)} replace />;
  }

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const fullName = form.fullName.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();

    if (fullName.length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (
      form.password.length < 8 ||
      !/[a-zA-Z]/.test(form.password) ||
      !/[0-9]/.test(form.password)
    ) {
      setError(
        "Password must be at least 8 characters and include both letters and numbers."
      );
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        fullName,
        email,
        password: form.password,
      };
      if (phone) {
        payload.phone = phone;
      }
      const createdUser = await register(payload);
      navigate(getRoleDashboardPath(createdUser.role), { replace: true });
    } catch (err) {
      setError(err?.message || "Unable to complete registration.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <span className="auth-eyebrow">Citizen Account Registration</span>
          <h1 style={{ fontSize: "1.5rem", marginBottom: "0.35rem" }}>
            Create Citizen Account
          </h1>
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-secondary)" }}>
            Submit complaints and track blockchain-verified FIR progress.
          </p>
        </div>

        {error && (
          <div style={{ marginBottom: "1rem" }}>
            <AlertBanner variant="error" message={error} onDismiss={() => setError("")} />
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate style={{ display: "grid", gap: "0.9rem" }}>
          <div className="form-field">
            <label htmlFor="reg-fullname" className="form-label">
              Full Name
            </label>
            <input
              id="reg-fullname"
              name="fullName"
              type="text"
              className="form-input"
              placeholder="e.g., Asha Verma"
              value={form.fullName}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="reg-email" className="form-label">
              Email Address
            </label>
            <input
              id="reg-email"
              name="email"
              type="email"
              className="form-input"
              placeholder="name@example.com"
              autoComplete="email"
              value={form.email}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="reg-phone" className="form-label">
              Phone Number (Optional)
            </label>
            <input
              id="reg-phone"
              name="phone"
              type="tel"
              className="form-input"
              placeholder="+919876543210"
              value={form.phone}
              onChange={handleChange}
              disabled={submitting}
            />
          </div>

          <div className="form-field">
            <label htmlFor="reg-password" className="form-label">
              Password
            </label>
            <input
              id="reg-password"
              name="password"
              type="password"
              className="form-input"
              placeholder="Min 8 chars, letters + numbers"
              autoComplete="new-password"
              value={form.password}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="reg-confirm" className="form-label">
              Confirm Password
            </label>
            <input
              id="reg-confirm"
              name="confirmPassword"
              type="password"
              className="form-input"
              placeholder="Re-enter password"
              autoComplete="new-password"
              value={form.confirmPassword}
              onChange={handleChange}
              disabled={submitting}
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting}
            style={{ width: "100%", marginTop: "0.25rem" }}
          >
            {submitting ? "Creating account..." : "Register Account"}
          </button>
        </form>

        <div className="auth-footer-links">
          <span>
            Already registered? <Link to="/login">Sign in</Link>
          </span>
          <Link to="/">Back to Home</Link>
        </div>
      </div>
    </div>
  );
}
