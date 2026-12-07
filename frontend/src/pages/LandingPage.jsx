import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { env } from "../config/env";
import CivicLedgerLogo from "../components/common/CivicLedgerLogo";

const WORKFLOW_STEPS = [
  {
    step: "1",
    title: "Off-Chain Complaint Intake",
    description:
      "Citizens submit incident complaints securely. Sensitive complainant identity and contact details remain strictly off-chain in PostgreSQL.",
  },
  {
    step: "2",
    title: "Canonical SHA-256 Digest",
    description:
      "Authorized officers convert eligible complaints into FIRs and generate a deterministic canonical SHA-256 hash committed to the case state.",
  },
  {
    step: "3",
    title: "MetaMask On-Chain Anchoring",
    description:
      "Officers sign FIR registration, status transitions, and closures directly through their authorized MetaMask wallet on FIRManagement.sol.",
  },
  {
    step: "4",
    title: "Tamper-Evident Verification",
    description:
      "Citizens, officers, and auditors verify off-chain records against immutable on-chain hashes and timestamps at any time.",
  },
];

const ROLE_CAPABILITIES = [
  {
    role: "Citizen Portal",
    badge: "CITIZEN",
    summary:
      "Register an account, file formal incident complaints, track real-time FIR lifecycle progress, and independently verify record hashes.",
  },
  {
    role: "Police Officer Portal",
    badge: "POLICE_OFFICER",
    summary:
      "Connect your authorized MetaMask wallet, review complaints, convert eligible cases into on-chain FIRs, update investigation stages, and close cases.",
  },
  {
    role: "Administration Portal",
    badge: "ADMIN",
    summary:
      "Monitor live system metrics, manage user accounts, provision officer profiles, and authorize or revoke police officer wallets on-chain.",
  },
];

export default function LandingPage() {
  const { isAuthenticated, user, getRoleDashboardPath } = useAuth();
  const dashboardPath = user ? getRoleDashboardPath(user.role) : "/login";

  return (
    <div id="home" className="landing-page">
      <header className="home-navbar">
        <div className="landing-container landing-navbar-inner">
          <Link to="/" className="home-brand">
            <span className="home-brand-icon">
              <CivicLedgerLogo size={26} />
            </span>
            <span>CivicLedger</span>
          </Link>

          <nav className="home-nav-links" aria-label="Primary navigation">
            <a href="#home" className="home-nav-link">
              Home
            </a>
            <a href="#about" className="home-nav-link">
              About
            </a>
            <a href="#features" className="home-nav-link">
              Features
            </a>
            <a href="#contact" className="home-nav-link">
              Contact
            </a>
          </nav>

          <div className="landing-hero-actions">
            {isAuthenticated ? (
              <Link to={dashboardPath} className="btn btn-primary btn-sm">
                Dashboard
              </Link>
            ) : (
              <Link to="/login" className="btn btn-primary btn-sm">
                Login
              </Link>
            )}
          </div>
        </div>
      </header>

      <section className="home-hero">
        <div className="landing-container landing-hero-grid home-hero-inner">
          <div>
            <h1>Smart FIR Management on Blockchain</h1>
            <p>
              Report, Track and Verify FIRs with Complete Transparency and
              Security.
            </p>
            <div className="landing-hero-actions">
              <Link
                to={isAuthenticated ? dashboardPath : "/register"}
                className="btn btn-primary"
              >
                Get Started
              </Link>
              <a href="#about" className="btn home-btn-ghost">
                Learn More
              </a>
            </div>
          </div>

          <div className="home-shield-stage">
            <div className="home-shield-glow">
              <CivicLedgerLogo size={108} />
              <div className="home-shield-caption">
                Verified on FIRManagement.sol
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="about" className="landing-section">
        <div className="landing-container">
          <h2 style={{ fontSize: "1.55rem", marginBottom: "0.35rem" }}>
            How the System Works
          </h2>
          <p style={{ color: "var(--color-text-secondary)" }}>
            End-to-end accountability from initial citizen complaint to verified
            case closure.
          </p>

          <div className="landing-cards-grid">
            {WORKFLOW_STEPS.map((item) => (
              <article key={item.step} className="card">
                <span className="landing-step-num">{item.step}</span>
                <h3 style={{ fontSize: "1.02rem", marginBottom: "0.45rem" }}>
                  {item.title}
                </h3>
                <p style={{ fontSize: "0.9rem", color: "var(--color-text-secondary)" }}>
                  {item.description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section
        id="features"
        className="landing-section"
        style={{
          backgroundColor: "var(--color-bg-surface)",
          borderTop: "1px solid var(--color-border)",
        }}
      >
        <div className="landing-container">
          <h2 style={{ fontSize: "1.55rem", marginBottom: "0.35rem" }}>
            Role-Based Portals &amp; Features
          </h2>
          <p style={{ color: "var(--color-text-secondary)" }}>
            Dedicated dashboards tailored for citizens, authorized investigators,
            and system administrators.
          </p>

          <div className="landing-cards-grid">
            {ROLE_CAPABILITIES.map((item) => (
              <article key={item.role} className="card">
                <div style={{ marginBottom: "0.6rem" }}>
                  <span className="badge badge-info">{item.badge}</span>
                </div>
                <h3 style={{ fontSize: "1.05rem", marginBottom: "0.45rem" }}>
                  {item.role}
                </h3>
                <p style={{ fontSize: "0.9rem", color: "var(--color-text-secondary)" }}>
                  {item.summary}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="contact" className="landing-section">
        <div className="landing-container">
          <div className="card">
            <div className="card-header">
              <h2 style={{ fontSize: "1.2rem" }}>
                Blockchain &amp; Portal Verification Details
              </h2>
              {!isAuthenticated && (
                <Link to="/register" className="btn btn-outline btn-sm">
                  Register Citizen Account
                </Link>
              )}
            </div>
            <div className="wallet-meta-grid">
              <div>
                <span className="wallet-meta-label">Smart Contract</span>
                <div className="mono">{env.contractAddress}</div>
              </div>
              <div>
                <span className="wallet-meta-label">Target Network</span>
                <div>
                  {env.chainName} (Chain ID {env.chainId})
                </div>
              </div>
              <div>
                <span className="wallet-meta-label">Privacy Model</span>
                <div>Off-Chain PostgreSQL PII • On-Chain SHA-256 Digest</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        CivicLedger FIR Management &amp; Tracking System • Off-Chain Privacy +
        On-Chain Verification
      </footer>
    </div>
  );
}
