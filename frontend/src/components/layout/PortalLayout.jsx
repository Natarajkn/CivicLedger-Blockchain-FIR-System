import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useWallet } from "../../context/WalletContext";
import CivicLedgerLogo from "../common/CivicLedgerLogo";
import StatusBadge from "../common/StatusBadge";
import { shortenAddress } from "../blockchain/WalletConnectCard";

function NavIcon({ name }) {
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

  switch (name) {
    case "home":
      return (
        <svg {...props}>
          <path d="M3 10.5L12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
        </svg>
      );
    case "file":
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="12" y1="18" x2="12" y2="12" />
          <line x1="9" y1="15" x2="15" y2="15" />
        </svg>
      );
    case "folder":
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="13" y2="17" />
        </svg>
      );
    case "user":
      return (
        <svg {...props}>
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      );
    case "shield":
      return (
        <svg {...props}>
          <path d="M12 2L4 5v6c0 5.5 3.4 10.6 8 12 4.6-1.4 8-6.5 8-12V5l-8-3z" />
        </svg>
      );
    case "users":
      return (
        <svg {...props}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      );
  }
}

const ROLE_NAV_ITEMS = {
  CITIZEN: [
    { to: "/citizen", label: "Dashboard", icon: "home", end: true },
    { to: "/citizen/submit-complaint", label: "File Complaint", icon: "file" },
    { to: "/citizen/tracking", label: "My FIRs", icon: "folder" },
    { to: "/citizen#profile", label: "Profile", icon: "user", isProfileAnchor: true },
  ],
  POLICE_OFFICER: [
    { to: "/officer", label: "Dashboard", icon: "home", end: true },
    { to: "/officer/complaints", label: "Complaints Queue", icon: "folder" },
    { to: "/officer/register-fir", label: "Register FIR", icon: "file" },
    { to: "/officer/firs", label: "FIR Records", icon: "shield" },
  ],
  ADMIN: [
    { to: "/admin", label: "System Overview", icon: "home", end: true },
    { to: "/admin/officers", label: "Police Officers", icon: "shield" },
    { to: "/admin/users", label: "User Management", icon: "users" },
  ],
};

function getInitials(fullName) {
  if (!fullName) return "U";
  const parts = fullName.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export default function PortalLayout({ title = "FIR Portal" }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { user, logout } = useAuth();
  const {
    metaMaskInstalled,
    account,
    isConnected,
    isCorrectChain,
    isConnecting,
    expectedChainName,
    connectWallet,
    switchNetwork,
  } = useWallet();
  const navigate = useNavigate();
  const location = useLocation();

  const navItems = ROLE_NAV_ITEMS[user?.role] || [];

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const handleProfileClick = (e) => {
    setMobileNavOpen(false);
    if (location.pathname === "/citizen") {
      e.preventDefault();
      const el = document.getElementById("profile");
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth" });
      }
    }
  };

  return (
    <div className="portal-shell">
      <aside className={`portal-sidebar ${mobileNavOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <div className="sidebar-brand-row">
            <div className="sidebar-brand-lockup">
              <CivicLedgerLogo size={28} />
              <div>
                <div className="sidebar-brand-title">CivicLedger</div>
                <div className="sidebar-brand-subtitle">Blockchain FIR Portal</div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline mobile-menu-btn"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle navigation"
            >
              {mobileNavOpen ? "Close" : "Menu"}
            </button>
          </div>
        </div>

        <nav
          className={`sidebar-nav ${mobileNavOpen ? "open" : ""}`}
          aria-label="Portal navigation"
        >
          {navItems.map((item) =>
            item.isProfileAnchor ? (
              <NavLink
                key={item.to}
                to={item.to}
                className={() =>
                  `sidebar-link ${location.hash === "#profile" ? "active" : ""}`
                }
                onClick={handleProfileClick}
              >
                <NavIcon name={item.icon} />
                <span>{item.label}</span>
              </NavLink>
            ) : (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `sidebar-link ${isActive && location.hash !== "#profile" ? "active" : ""}`
                }
                onClick={() => setMobileNavOpen(false)}
              >
                <NavIcon name={item.icon} />
                <span>{item.label}</span>
              </NavLink>
            )
          )}

          <button
            type="button"
            className="sidebar-link sidebar-logout-btn"
            onClick={handleLogout}
          >
            <NavIcon name="logout" />
            <span>Logout</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <div style={{ fontWeight: 600, color: "#e2e8f0" }}>{user?.fullName}</div>
          <div style={{ fontSize: "0.78rem", marginTop: "0.2rem" }}>{user?.email}</div>
          {user?.officerProfile && (
            <div style={{ fontSize: "0.76rem", marginTop: "0.35rem", color: "#cbd5e1" }}>
              Badge: {user.officerProfile.badgeNumber} ({user.officerProfile.stationCode})
            </div>
          )}
        </div>
      </aside>

      <div className="portal-main">
        <header className="portal-topbar">
          <div className="topbar-left">
            <h2 style={{ fontSize: "1.05rem", fontWeight: 600 }}>{title}</h2>
            {user?.role && <StatusBadge status={user.role} />}
          </div>

          <div className="topbar-actions">
            {!metaMaskInstalled ? (
              <span className="badge badge-neutral" title="Install MetaMask extension">
                MetaMask Not Detected
              </span>
            ) : !isConnected ? (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => connectWallet().catch(() => {})}
                disabled={isConnecting}
              >
                {isConnecting ? "Connecting..." : "Connect MetaMask"}
              </button>
            ) : !isCorrectChain ? (
              <div className="wallet-pill wallet-pill-warn">
                <span>Wrong Network</span>
                <button
                  type="button"
                  className="btn btn-sm btn-navy"
                  onClick={() => switchNetwork().catch(() => {})}
                >
                  Switch to {expectedChainName}
                </button>
              </div>
            ) : (
              <div className="wallet-pill wallet-pill-ok" title={account}>
                <span className="wallet-dot" aria-hidden="true" />
                <span className="mono">{shortenAddress(account)}</span>
              </div>
            )}

            <div className="user-chip" title={user?.email}>
              <span className="user-avatar-circle" aria-hidden="true">
                {getInitials(user?.fullName)}
              </span>
              <span>{user?.fullName}</span>
            </div>

            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={handleLogout}
            >
              Sign Out
            </button>
          </div>
        </header>

        <main className="portal-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
