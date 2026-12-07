import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../context/AuthContext";
import { WalletProvider } from "../context/WalletContext";
import { AppRoutes } from "../App";
import { setStoredToken } from "../services/apiClient";
import * as authApi from "../services/authApi";
import * as complaintApi from "../services/complaintApi";
import * as firApi from "../services/firApi";
import * as adminApi from "../services/adminApi";
import * as blockchainService from "../services/blockchainService";

function renderAppAt(initialPath) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <WalletProvider>
          <AppRoutes />
        </WalletProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe("Stage 2 Landing, Auth, ProtectedRoute & PortalLayout", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the LandingPage with Fig. 2 navbar, hero, and workflow sections", () => {
    renderAppAt("/");

    expect(
      screen.getByRole("heading", { name: /Smart FIR Management on Blockchain/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Home$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^About$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Features$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Contact$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Login$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Get Started/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Learn More/i })).toBeInTheDocument();
    expect(screen.getByText(/How the System Works/i)).toBeInTheDocument();
  });

  it("redirects unauthenticated users from private routes to /login", async () => {
    renderAppAt("/admin");

    await waitFor(() =>
      expect(screen.getByText(/Login to Your Account/i)).toBeInTheDocument()
    );
    expect(screen.getByRole("link", { name: /Register here/i })).toBeInTheDocument();
  });

  it("authenticates users via LoginPage and redirects according to role", async () => {
    vi.spyOn(complaintApi, "fetchComplaints").mockResolvedValue([]);
    vi.spyOn(firApi, "fetchAllFirs").mockResolvedValue([]);
    vi.spyOn(authApi, "loginUser").mockResolvedValueOnce({
      token: "officer-jwt",
      user: {
        id: "off-1",
        email: "officer@police.gov",
        fullName: "Inspector Arjun",
        role: "POLICE_OFFICER",
        officerProfile: {
          badgeNumber: "B-101",
          stationCode: "STN-01",
          walletAddress: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
        },
      },
    });

    renderAppAt("/login");

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "officer@police.gov" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "OfficerPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Login$/i }));

    await waitFor(() =>
      expect(screen.getByText(/Police Officer Portal/i)).toBeInTheDocument()
    );
    expect(
      screen.getAllByRole("link", { name: /Complaints Queue/i }).length
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getAllByRole("link", { name: /Register FIR/i }).length
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole("link", { name: /FIR Records/i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/User Management/i)).not.toBeInTheDocument();
  });

  it("validates and submits Citizen registration on RegisterPage", async () => {
    vi.spyOn(complaintApi, "fetchMyComplaints").mockResolvedValue([]);
    vi.spyOn(firApi, "fetchMyFirs").mockResolvedValue([]);
    vi.spyOn(authApi, "registerCitizen").mockResolvedValueOnce({
      token: "citizen-jwt",
      user: {
        id: "cit-1",
        email: "asha@example.com",
        fullName: "Asha Verma",
        role: "CITIZEN",
      },
    });

    renderAppAt("/register");

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: "Asha Verma" },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "asha@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: "CitizenPass123" },
    });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: "Mismatch123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Register Account/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/Passwords do not match/i);

    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: "CitizenPass123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Register Account/i }));

    await waitFor(() =>
      expect(screen.getByText(/Citizen Portal/i)).toBeInTheDocument()
    );
    expect(
      screen.getByRole("link", { name: /^File Complaint$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^My FIRs$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^Profile$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Logout$/i })
    ).toBeInTheDocument();
  });

  it("blocks CITIZEN role from /admin and displays MetaMask status in PortalLayout", async () => {
    vi.spyOn(complaintApi, "fetchMyComplaints").mockResolvedValue([]);
    vi.spyOn(firApi, "fetchMyFirs").mockResolvedValue([]);
    const mockAddress = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
    window.ethereum = {
      request: vi.fn(async ({ method }) => {
        if (method === "eth_accounts") return [mockAddress];
        if (method === "eth_chainId") return "0x7a69";
        return null;
      }),
      on: vi.fn(),
      removeListener: vi.fn(),
    };

    setStoredToken("existing-citizen-jwt");
    vi.spyOn(authApi, "fetchCurrentUser").mockResolvedValueOnce({
      id: "cit-2",
      email: "ravi@example.com",
      fullName: "Ravi Kumar",
      role: "CITIZEN",
    });

    renderAppAt("/admin");

    await waitFor(() =>
      expect(screen.getByText(/Citizen Portal/i)).toBeInTheDocument()
    );
    expect(screen.queryByText(/Administrator Portal/i)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("0x7099...79C8")).toBeInTheDocument()
    );
  });

  it("renders Admin sidebar navigation when authenticated as ADMIN", async () => {
    setStoredToken("existing-admin-jwt");
    vi.spyOn(authApi, "fetchCurrentUser").mockResolvedValueOnce({
      id: "adm-1",
      email: "admin@fir.gov",
      fullName: "System Admin",
      role: "ADMIN",
    });
    vi.spyOn(adminApi, "fetchSystemStats").mockResolvedValueOnce({
      users: { total: 4, active: 4, inactive: 0, byRole: { ADMIN: 1, POLICE_OFFICER: 1, CITIZEN: 2 } },
      officers: { total: 1, authorized: 1, unauthorized: 0 },
      complaints: { total: 2, byStatus: { SUBMITTED: 1, UNDER_REVIEW: 0, CONVERTED_TO_FIR: 1, REJECTED: 0 } },
      firs: { total: 1, active: 1, closed: 0, pendingChainSync: 0, confirmedChainSync: 1, byStatus: { REGISTERED: 1 } },
    });
    vi.spyOn(adminApi, "fetchAllOfficers").mockResolvedValueOnce([]);
    vi.spyOn(blockchainService, "getOnChainAdmin").mockResolvedValueOnce(
      "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
    );

    renderAppAt("/admin");

    await waitFor(() =>
      expect(screen.getByText(/Administrator Portal/i)).toBeInTheDocument()
    );
    expect(screen.getByRole("link", { name: /System Overview/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Police Officers/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /User Management/i })).toBeInTheDocument();
  });
});
