import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AlertBanner from "../components/common/AlertBanner";
import CivicLedgerLogo from "../components/common/CivicLedgerLogo";

function MailIcon() {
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
      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
      <polyline points="22,6 12,13 2,6" />
    </svg>
  );
}

function LockIcon() {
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
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

export default function LoginPage() {
  const { isAuthenticated, user, login, getRoleDashboardPath } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (isAuthenticated && user) {
    return <Navigate to={getRoleDashboardPath(user.role)} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter both your email address and password.");
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login({ email: trimmedEmail, password });
      navigate(getRoleDashboardPath(loggedInUser.role), { replace: true });
    } catch (err) {
      setError(err?.message || "Unable to sign in. Please verify your credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-split-page">
      <section className="login-brand-pane" aria-label="CivicLedger branding">
        <div className="login-brand-content">
          <div className="login-brand-emblem">
            <CivicLedgerLogo size={54} />
          </div>
          <div className="login-brand-title">CivicLedger</div>
          <p className="login-brand-desc">
            Blockchain-Based FIR Management and Tracking System
          </p>
          <div className="login-brand-pillars">
            Transparent • Secure • Citizen-Centric
          </div>
        </div>
      </section>

      <section className="login-form-pane">
        <div className="login-card">
          <div className="login-card-header">
            <h1>Login to Your Account</h1>
            <p>Access your dashboard</p>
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

          <form
            onSubmit={handleSubmit}
            noValidate
            style={{ display: "grid", gap: "1rem" }}
          >
            <div className="form-field">
              <label htmlFor="login-email" className="form-label">
                Email Address
              </label>
              <div className="input-icon-wrap">
                <span className="input-icon-prefix">
                  <MailIcon />
                </span>
                <input
                  id="login-email"
                  type="email"
                  className="form-input input-with-icon"
                  placeholder="Email Address"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="login-password" className="form-label">
                Password
              </label>
              <div className="input-icon-wrap">
                <span className="input-icon-prefix">
                  <LockIcon />
                </span>
                <input
                  id="login-password"
                  type="password"
                  className="form-input input-with-icon"
                  placeholder="Password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
              style={{ width: "100%", marginTop: "0.25rem" }}
            >
              {submitting ? "Signing in..." : "Login"}
            </button>
          </form>

          <div className="auth-footer-links">
            <span>
              Don&apos;t have an account? <Link to="/register">Register here</Link>
            </span>
            <Link to="/">Back to Home</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
