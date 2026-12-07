import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../context/AuthContext";
import { WalletProvider } from "../context/WalletContext";
import { AppRoutes } from "../App";
import { setStoredToken } from "../services/apiClient";
import * as authApi from "../services/authApi";
import * as adminApi from "../services/adminApi";
import * as blockchainService from "../services/blockchainService";

const ADMIN_WALLET = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const OFFICER_WALLET = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

const ADMIN_USER = {
  id: "adm-user-1",
  email: "admin@fir.gov",
  fullName: "System Administrator",
  role: "ADMIN",
  isActive: true,
};

const SAMPLE_STATS = {
  users: {
    total: 12,
    active: 11,
    inactive: 1,
    byRole: { ADMIN: 1, POLICE_OFFICER: 3, CITIZEN: 8 },
  },
  officers: {
    total: 3,
    authorized: 2,
    unauthorized: 1,
  },
  complaints: {
    total: 9,
    byStatus: {
      SUBMITTED: 2,
      UNDER_REVIEW: 3,
      CONVERTED_TO_FIR: 3,
      REJECTED: 1,
    },
  },
  firs: {
    total: 5,
    active: 4,
    closed: 1,
    pendingChainSync: 1,
    confirmedChainSync: 4,
    byStatus: {
      REGISTERED: 1,
      UNDER_REVIEW: 1,
      INVESTIGATION_IN_PROGRESS: 1,
      EVIDENCE_COLLECTED: 1,
      CHARGESHEET_FILED: 0,
      CLOSED: 1,
    },
  },
};

const SAMPLE_OFFICERS = [
  {
    id: "off-prof-1",
    userId: "off-user-1",
    badgeNumber: "BADGE-101",
    rank: "Inspector",
    stationName: "Central Police Station",
    stationCode: "STN-101",
    walletAddress: OFFICER_WALLET,
    isChainAuthorized: false,
    authorizedTxHash: null,
    revokedTxHash: null,
    user: {
      id: "off-user-1",
      email: "arjun@police.gov",
      fullName: "Inspector Arjun",
      phone: "+919876543210",
      isActive: true,
      createdAt: "2026-12-01T10:00:00Z",
    },
  },
  {
    id: "off-prof-2",
    userId: "off-user-2",
    badgeNumber: "BADGE-202",
    rank: "Sub-Inspector",
    stationName: "North Station",
    stationCode: "STN-102",
    walletAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
    isChainAuthorized: true,
    authorizedTxHash: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    revokedTxHash: null,
    user: {
      id: "off-user-2",
      email: "meera@police.gov",
      fullName: "SI Meera",
      phone: null,
      isActive: true,
      createdAt: "2026-12-02T10:00:00Z",
    },
  },
];

function setupConnectedAdminWallet() {
  window.ethereum = {
    request: vi.fn(async ({ method }) => {
      if (method === "eth_accounts") return [ADMIN_WALLET];
      if (method === "eth_chainId") return "0x7a69";
      return null;
    }),
    on: vi.fn(),
    removeListener: vi.fn(),
  };
}

function renderAdminRoute(path) {
  setStoredToken("admin-jwt");
  vi.spyOn(authApi, "fetchCurrentUser").mockResolvedValue(ADMIN_USER);

  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <WalletProvider>
          <AppRoutes />
        </WalletProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe("Stage 5 Admin Dashboard, Users & Officers", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupConnectedAdminWallet();
  });

  it("renders AdminDashboard with live PostgreSQL statistics and officers overview", async () => {
    vi.spyOn(adminApi, "fetchSystemStats").mockResolvedValueOnce(SAMPLE_STATS);
    vi.spyOn(adminApi, "fetchAllOfficers").mockResolvedValueOnce(SAMPLE_OFFICERS);
    vi.spyOn(blockchainService, "getOnChainAdmin").mockResolvedValueOnce(ADMIN_WALLET);

    renderAdminRoute("/admin");

    expect(await screen.findByText(/11 active • 1 inactive/i)).toBeInTheDocument();
    expect(screen.getByText(/2 authorized • 1 pending\/revoked/i)).toBeInTheDocument();
    expect(screen.getByText(/Confirmed: 4/i)).toBeInTheDocument();
    expect(screen.getByText("Inspector Arjun")).toBeInTheDocument();
    expect(screen.getByText("BADGE-101")).toBeInTheDocument();
  });

  it("displays an error alert when AdminDashboard fails to load stats", async () => {
    vi.spyOn(adminApi, "fetchSystemStats").mockRejectedValueOnce(
      new Error("PostgreSQL stats query timed out")
    );
    vi.spyOn(adminApi, "fetchAllOfficers").mockResolvedValueOnce([]);

    renderAdminRoute("/admin");

    expect(
      await screen.findByText(/PostgreSQL stats query timed out/i)
    ).toBeInTheDocument();
  });

  it("filters users and toggles account status in AdminUsersPage (self-deactivation disabled)", async () => {
    const initialUsers = [
      ADMIN_USER,
      {
        id: "cit-user-1",
        email: "ravi@example.com",
        fullName: "Ravi Kumar",
        phone: "+919000011111",
        role: "CITIZEN",
        isActive: true,
        createdAt: "2026-12-03T10:00:00Z",
        officerProfile: null,
      },
    ];

    const fetchUsersSpy = vi
      .spyOn(adminApi, "fetchAllUsers")
      .mockResolvedValueOnce(initialUsers)
      .mockResolvedValueOnce([initialUsers[1]]);

    const updateStatusSpy = vi
      .spyOn(adminApi, "updateUserStatus")
      .mockResolvedValueOnce({
        ...initialUsers[1],
        isActive: false,
      });

    renderAdminRoute("/admin/users");

    expect(await screen.findByText("Ravi Kumar")).toBeInTheDocument();

    // Admin's own Deactivate button must be disabled
    const deactivateButtons = screen.getAllByRole("button", { name: /Deactivate/i });
    expect(deactivateButtons[0]).toBeDisabled();
    expect(deactivateButtons[1]).not.toBeDisabled();

    // Search filter calls fetchAllUsers with { search: "ravi" }
    fireEvent.change(screen.getByLabelText(/Search users/i), {
      target: { value: "ravi" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Search$/i }));

    await waitFor(() =>
      expect(fetchUsersSpy).toHaveBeenLastCalledWith({ search: "ravi" })
    );

    // Deactivate citizen account
    fireEvent.click(await screen.findByRole("button", { name: /Deactivate/i }));
    await waitFor(() =>
      expect(updateStatusSpy).toHaveBeenCalledWith("cit-user-1", false)
    );
    expect(
      await screen.findByText(/Ravi Kumar \(ravi@example.com\) has been deactivated/i)
    ).toBeInTheDocument();
  });

  it("validates and creates a police officer account on AdminOfficersPage", async () => {
    vi.spyOn(adminApi, "fetchAllOfficers")
      .mockResolvedValueOnce(SAMPLE_OFFICERS)
      .mockResolvedValueOnce(SAMPLE_OFFICERS);
    vi.spyOn(blockchainService, "getOnChainAdmin").mockResolvedValueOnce(ADMIN_WALLET);
    const createSpy = vi.spyOn(adminApi, "createOfficer").mockResolvedValueOnce({
      id: "off-user-3",
      fullName: "Officer Kiran",
      email: "kiran@police.gov",
      officerProfile: { badgeNumber: "BADGE-303" },
    });

    renderAdminRoute("/admin/officers");

    expect(await screen.findByText("Inspector Arjun")).toBeInTheDocument();

    // Invalid wallet check
    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: "Officer Kiran" },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "kiran@police.gov" },
    });
    fireEvent.change(screen.getByLabelText(/Temporary Password/i), {
      target: { value: "OfficerPass1" },
    });
    fireEvent.change(screen.getByLabelText(/Badge Number/i), {
      target: { value: "BADGE-303" },
    });
    fireEvent.change(screen.getByLabelText(/Police Station Name/i), {
      target: { value: "East Station" },
    });
    fireEvent.change(screen.getByLabelText(/Station Code/i), {
      target: { value: "stn-303" },
    });
    fireEvent.change(screen.getByLabelText(/Public MetaMask Wallet Address/i), {
      target: { value: "not-a-wallet" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Officer Account/i }));

    expect(
      await screen.findByText(/Please enter a valid Ethereum wallet address/i)
    ).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    // Valid wallet submission
    fireEvent.change(screen.getByLabelText(/Public MetaMask Wallet Address/i), {
      target: { value: OFFICER_WALLET },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Officer Account/i }));

    await waitFor(() =>
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: "Officer Kiran",
          email: "kiran@police.gov",
          badgeNumber: "BADGE-303",
          stationCode: "STN-303",
          walletAddress: OFFICER_WALLET,
        })
      )
    );
    expect(
      await screen.findByText(/Officer account created for Officer Kiran \(BADGE-303\)/i)
    ).toBeInTheDocument();
  });

  it("executes MetaMask authorizeOfficer & revokeOfficer and handles user rejection", async () => {
    vi.spyOn(adminApi, "fetchAllOfficers").mockResolvedValueOnce(SAMPLE_OFFICERS);
    vi.spyOn(blockchainService, "getOnChainAdmin").mockResolvedValueOnce(ADMIN_WALLET);

    const execTxSpy = vi
      .spyOn(blockchainService, "executeContractTransaction")
      .mockResolvedValueOnce({
        txHash: "0x1111111111111111111111111111111111111111111111111111111111111111",
        blockNumber: 42,
      })
      .mockRejectedValueOnce(
        new Error("MetaMask transaction was rejected in your wallet.")
      );

    const authSpy = vi
      .spyOn(adminApi, "authorizeOfficer")
      .mockResolvedValueOnce({
        ...SAMPLE_OFFICERS[0],
        isChainAuthorized: true,
        authorizedTxHash:
          "0x1111111111111111111111111111111111111111111111111111111111111111",
      });
    const revokeSpy = vi.spyOn(adminApi, "revokeOfficer");

    renderAdminRoute("/admin/officers");

    const authBtn = await screen.findByRole("button", { name: /^Authorize Officer$/i });
    await waitFor(() => expect(authBtn).not.toBeDisabled());
    fireEvent.click(authBtn);

    await waitFor(() =>
      expect(execTxSpy).toHaveBeenNthCalledWith(1, {
        method: "authorizeOfficer",
        args: [OFFICER_WALLET],
        expectedSigner: ADMIN_WALLET,
      })
    );
    await waitFor(() =>
      expect(authSpy).toHaveBeenCalledWith(
        "off-prof-1",
        "0x1111111111111111111111111111111111111111111111111111111111111111"
      )
    );
    expect(
      await screen.findByText(/Officer BADGE-101 authorized on-chain and in database/i)
    ).toBeInTheDocument();

    // Now test revoke rejection (does not call backend revokeOfficer)
    const revokeBtns = screen.getAllByRole("button", { name: /^Revoke Officer$/i });
    fireEvent.click(revokeBtns[0]);

    expect(
      await screen.findByText(/MetaMask transaction was rejected in your wallet/i)
    ).toBeInTheDocument();
    expect(revokeSpy).not.toHaveBeenCalled();
  });
});
