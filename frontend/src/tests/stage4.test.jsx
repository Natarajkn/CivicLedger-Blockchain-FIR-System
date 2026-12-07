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
import * as blockchainService from "../services/blockchainService";

const OFFICER_WALLET = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

const OFFICER_USER = {
  id: "off-user-1",
  email: "inspector@police.gov",
  fullName: "Inspector Arjun",
  role: "POLICE_OFFICER",
  officerProfile: {
    id: "off-prof-1",
    badgeNumber: "BADGE-101",
    rank: "Inspector",
    stationName: "Central Station",
    stationCode: "STN-101",
    walletAddress: OFFICER_WALLET,
    isChainAuthorized: true,
  },
};

function setupConnectedMetaMask() {
  window.ethereum = {
    request: vi.fn(async ({ method }) => {
      if (method === "eth_accounts") return [OFFICER_WALLET];
      if (method === "eth_chainId") return "0x7a69";
      return null;
    }),
    on: vi.fn(),
    removeListener: vi.fn(),
  };
}

function renderOfficerRoute(path, user = OFFICER_USER) {
  setStoredToken("officer-jwt");
  vi.spyOn(authApi, "fetchCurrentUser").mockResolvedValue(user);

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

describe("Stage 4 Police Officer Dashboard & FIR Lifecycle", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupConnectedMetaMask();
  });

  it("renders OfficerDashboard with officer profile, stats, and recent FIRs", async () => {
    vi.spyOn(complaintApi, "fetchComplaints").mockResolvedValueOnce([
      {
        id: "cmp-1",
        complaintNumber: "CMP-2026-0001",
        incidentTitle: "Cyber Phishing",
        incidentCategory: "CYBER_FRAUD",
        stationCode: "STN-101",
        status: "SUBMITTED",
        createdAt: "2026-12-01T10:00:00Z",
      },
    ]);
    vi.spyOn(firApi, "fetchAllFirs").mockResolvedValueOnce([
      {
        id: "fir-1",
        firId: "FIR-2026-ABCD1234",
        incidentTitle: "Server Intrusion",
        stationCode: "STN-101",
        status: "UNDER_REVIEW",
        chainSyncStatus: "CONFIRMED",
        isClosed: false,
        updatedAt: "2026-12-01T12:00:00Z",
      },
    ]);

    renderOfficerRoute("/officer");

    await waitFor(() =>
      expect(screen.getByText(/Inspector • BADGE-101/i)).toBeInTheDocument()
    );
    await waitFor(() =>
      expect(screen.getByText("CMP-2026-0001")).toBeInTheDocument()
    );
    expect(screen.getByText("FIR-2026-ABCD1234")).toBeInTheDocument();
  });

  it("converts an eligible complaint into an FIR, executes MetaMask registerFIR, and confirms receipt", async () => {
    const sampleComplaint = {
      id: "cmp-1",
      complaintNumber: "CMP-2026-0001",
      complainantName: "Asha Verma",
      complainantPhone: "+919876543210",
      complainantAddress: "12 MG Road",
      incidentTitle: "Cyber Phishing",
      incidentCategory: "CYBER_FRAUD",
      incidentLocation: "Bengaluru",
      incidentDate: "2026-12-01T09:00:00Z",
      incidentDescription: "Fraudulent link drained bank balance.",
      stationCode: "STN-101",
      status: "SUBMITTED",
      createdAt: "2026-12-01T10:00:00Z",
      fir: null,
    };

    vi.spyOn(complaintApi, "fetchComplaints").mockResolvedValue([sampleComplaint]);

    const convertSpy = vi
      .spyOn(complaintApi, "convertComplaintToFir")
      .mockResolvedValueOnce({
        fir: { firId: "FIR-2026-NEW00001" },
        canonicalDataHash:
          "0x1111111111111111111111111111111111111111111111111111111111111111",
        blockchainPayload: {
          method: "registerFIR",
          args: [
            "FIR-2026-NEW00001",
            "0x1111111111111111111111111111111111111111111111111111111111111111",
          ],
          expectedSigner: OFFICER_WALLET,
        },
      });

    const txSpy = vi
      .spyOn(blockchainService, "executeContractTransaction")
      .mockResolvedValueOnce({
        txHash:
          "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        blockNumber: 5,
      });

    const confirmSpy = vi
      .spyOn(firApi, "confirmFirRegistration")
      .mockResolvedValueOnce({
        firId: "FIR-2026-NEW00001",
        registerTxHash:
          "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      });

    renderOfficerRoute("/officer/complaints");

    await waitFor(() =>
      expect(screen.getByText("CMP-2026-0001")).toBeInTheDocument()
    );

    fireEvent.click(screen.getByRole("button", { name: /Review \/ Convert/i }));

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Convert & Sign FIR in MetaMask/i })
      ).toBeEnabled()
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Convert & Sign FIR in MetaMask/i })
    );

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        /FIR-2026-NEW00001/
      )
    );
    expect(convertSpy).toHaveBeenCalledTimes(1);
    expect(txSpy).toHaveBeenCalledWith(
      expect.objectContaining({ method: "registerFIR" })
    );
    expect(confirmSpy).toHaveBeenCalledWith(
      "FIR-2026-NEW00001",
      "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    );
  });

  it("handles MetaMask rejection during direct FIR registration and exposes pending recovery link", async () => {
    vi.spyOn(firApi, "registerDirectFir").mockResolvedValueOnce({
      fir: { firId: "FIR-2026-PEND0001" },
      blockchainPayload: {
        method: "registerFIR",
        args: [
          "FIR-2026-PEND0001",
          "0x2222222222222222222222222222222222222222222222222222222222222222",
        ],
        expectedSigner: OFFICER_WALLET,
      },
    });

    vi.spyOn(blockchainService, "executeContractTransaction").mockRejectedValueOnce(
      new Error("MetaMask request was rejected by the user.")
    );

    renderOfficerRoute("/officer/register-fir");

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Register FIR & Sign in MetaMask/i })
      ).toBeEnabled()
    );

    fireEvent.change(screen.getByLabelText(/Complainant Full Name/i), {
      target: { value: "Ravi Kumar" },
    });
    fireEvent.change(screen.getByLabelText(/Complainant Phone/i), {
      target: { value: "+919800000000" },
    });
    fireEvent.change(screen.getByLabelText(/Complainant Address/i), {
      target: { value: "10 Residency Road" },
    });
    fireEvent.change(screen.getByLabelText(/Incident Title/i), {
      target: { value: "Vehicle Theft" },
    });
    fireEvent.change(screen.getByLabelText(/Incident Location/i), {
      target: { value: "Indiranagar Metro" },
    });
    fireEvent.change(screen.getByLabelText(/Incident Date & Time/i), {
      target: { value: "2026-12-03T18:00" },
    });
    fireEvent.change(screen.getByLabelText(/Incident Description/i), {
      target: { value: "Motorcycle parked near metro entrance was stolen." },
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Register FIR & Sign in MetaMask/i })
    );

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/FIR-2026-PEND0001/)
    );
    expect(
      screen.getByRole("link", { name: /Recover Pending FIR FIR-2026-PEND0001/i })
    ).toBeInTheDocument();
  });

  it("supports status update, FIR closure, and pending tx recovery on OfficerFirDetailPage", async () => {
    const baseFir = {
      id: "fir-1",
      firId: "FIR-2026-LIFE0001",
      complainantName: "Asha Verma",
      complainantPhone: "+919876543210",
      complainantAddress: "12 MG Road",
      incidentTitle: "Cyber Fraud",
      incidentCategory: "CYBER_FRAUD",
      incidentLocation: "Bengaluru",
      incidentDate: "2026-12-01T09:00:00Z",
      incidentDescription: "Unauthorized debit.",
      stationCode: "STN-101",
      status: "REGISTERED",
      chainSyncStatus: "CONFIRMED",
      isClosed: false,
      currentDataHash:
        "0x1111111111111111111111111111111111111111111111111111111111111111",
      registerTxHash:
        "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      investigationRecords: [],
    };

    vi.spyOn(firApi, "fetchFirDetails").mockResolvedValueOnce(baseFir);

    vi.spyOn(firApi, "prepareStatusUpdate").mockResolvedValueOnce({
      blockchainPayload: {
        method: "updateFIRStatus",
        args: [
          "FIR-2026-LIFE0001",
          1,
          "0x3333333333333333333333333333333333333333333333333333333333333333",
        ],
        expectedSigner: OFFICER_WALLET,
      },
    });

    vi.spyOn(blockchainService, "executeContractTransaction")
      .mockResolvedValueOnce({
        txHash:
          "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        blockNumber: 7,
      })
      .mockResolvedValueOnce({
        txHash:
          "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        blockNumber: 8,
      });

    vi.spyOn(firApi, "confirmStatusUpdate").mockResolvedValueOnce({
      ...baseFir,
      status: "UNDER_REVIEW",
      currentDataHash:
        "0x3333333333333333333333333333333333333333333333333333333333333333",
    });

    vi.spyOn(firApi, "prepareClosure").mockResolvedValueOnce({
      blockchainPayload: {
        method: "closeFIR",
        args: [
          "FIR-2026-LIFE0001",
          "0x4444444444444444444444444444444444444444444444444444444444444444",
        ],
        expectedSigner: OFFICER_WALLET,
      },
    });

    vi.spyOn(firApi, "confirmClosure").mockResolvedValueOnce({
      ...baseFir,
      status: "CLOSED",
      isClosed: true,
      closedAt: "2026-12-04T12:00:00Z",
      closeTxHash:
        "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
    });

    renderOfficerRoute("/officer/firs/FIR-2026-LIFE0001");

    await waitFor(() =>
      expect(screen.getByText(/Advance Investigation Status/i)).toBeInTheDocument()
    );

    // Update status REGISTERED -> UNDER_REVIEW
    fireEvent.change(screen.getByLabelText(/Investigation Update Notes/i), {
      target: { value: "Assigned to cyber crime investigator." },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Update to UNDER REVIEW/i })
    );

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/Status updated to UNDER REVIEW/i)
    );

    // Close FIR
    fireEvent.change(screen.getByLabelText(/Final Closure Notes/i), {
      target: { value: "Investigation completed and resolved." },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Close FIR & Sign in MetaMask/i })
    );

    await waitFor(() =>
      expect(
        screen.getByText(/This FIR was permanently closed/i)
      ).toBeInTheDocument()
    );
  });
});
