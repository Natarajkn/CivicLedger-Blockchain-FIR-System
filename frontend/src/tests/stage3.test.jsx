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

const CITIZEN_USER = {
  id: "cit-100",
  email: "asha@example.com",
  fullName: "Asha Verma",
  phone: "+919876543210",
  role: "CITIZEN",
};

function renderCitizenRoute(path) {
  setStoredToken("citizen-jwt");
  vi.spyOn(authApi, "fetchCurrentUser").mockResolvedValue(CITIZEN_USER);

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

describe("Stage 3 Citizen Dashboard, Complaints, Tracking & Verification", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders CitizenDashboard with profile info, summary stats, and recent complaints", async () => {
    vi.spyOn(complaintApi, "fetchMyComplaints").mockResolvedValueOnce([
      {
        id: "cmp-1",
        complaintNumber: "CMP-2026-AABBCCDD",
        incidentTitle: "UPI Phishing Fraud",
        incidentCategory: "CYBER_FRAUD",
        stationCode: "STN-101",
        status: "CONVERTED_TO_FIR",
        createdAt: "2026-12-01T10:00:00Z",
        fir: { firId: "FIR-2026-11223344", status: "UNDER_REVIEW", isClosed: false },
      },
      {
        id: "cmp-2",
        complaintNumber: "CMP-2026-EEFF0011",
        incidentTitle: "Lost Laptop",
        incidentCategory: "THEFT",
        stationCode: "STN-102",
        status: "SUBMITTED",
        createdAt: "2026-12-02T11:00:00Z",
        fir: null,
      },
    ]);

    vi.spyOn(firApi, "fetchMyFirs").mockResolvedValueOnce([
      {
        id: "fir-1",
        firId: "FIR-2026-11223344",
        incidentTitle: "UPI Phishing Fraud",
        incidentCategory: "CYBER_FRAUD",
        stationCode: "STN-101",
        status: "UNDER_REVIEW",
        chainSyncStatus: "CONFIRMED",
        isClosed: false,
        registeredAt: "2026-12-01T12:00:00Z",
        updatedAt: "2026-12-01T14:00:00Z",
      },
    ]);

    renderCitizenRoute("/citizen");

    await waitFor(() =>
      expect(screen.getAllByText("Asha Verma").length).toBeGreaterThanOrEqual(2)
    );
    expect(screen.getAllByText("asha@example.com").length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByRole("heading", { name: /Citizen Dashboard/i })
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("CMP-2026-AABBCCDD")).toBeInTheDocument()
    );
    expect(screen.getByText("CMP-2026-EEFF0011")).toBeInTheDocument();
    expect(screen.getAllByText("FIR-2026-11223344").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Recent Activities/i)).toBeInTheDocument();
    expect(screen.getByText("Verified ✓")).toBeInTheDocument();
  });

  it("validates, submits, and handles API errors on SubmitComplaintPage", async () => {
    const submitSpy = vi
      .spyOn(complaintApi, "submitComplaint")
      .mockRejectedValueOnce(new Error("Station code is currently invalid."))
      .mockResolvedValueOnce({
        id: "cmp-new",
        complaintNumber: "CMP-2026-99887766",
        status: "SUBMITTED",
      });

    renderCitizenRoute("/citizen/submit-complaint");

    await waitFor(() =>
      expect(screen.getByLabelText(/Complainant Full Name/i)).toHaveValue("Asha Verma")
    );
    expect(
      screen.getByRole("heading", { name: /File a New Complaint/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Incident Details/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Your complaint will be securely recorded on blockchain\./i)
    ).toBeInTheDocument();

    // Missing required address triggers validation error without hitting API
    fireEvent.click(screen.getByRole("button", { name: /^Submit Complaint$/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/address/i);
    expect(submitSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Residential Address/i), {
      target: { value: "42 Indiranagar, Bengaluru" },
    });
    fireEvent.change(screen.getByLabelText(/Incident Title/i), {
      target: { value: "Unauthorized Bank Transfer" },
    });
    fireEvent.change(screen.getByLabelText(/Incident Location/i), {
      target: { value: "MG Road, Bengaluru" },
    });
    fireEvent.change(screen.getByLabelText(/Incident Date & Time/i), {
      target: { value: "2026-12-01T10:30" },
    });
    fireEvent.change(screen.getByLabelText(/Detailed Incident Description/i), {
      target: { value: "Fraudulent link resulted in unauthorized UPI debit from account." },
    });

    // First attempt surfaces backend API error
    fireEvent.click(screen.getByRole("button", { name: /^Submit Complaint$/i }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Station code is currently invalid\./i
      )
    );

    // Second attempt succeeds with real complaintNumber
    fireEvent.click(screen.getByRole("button", { name: /^Submit Complaint$/i }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/CMP-2026-99887766/)
    );
    expect(submitSpy).toHaveBeenCalledTimes(2);
  });

  it("displays FIR tracking timeline and verifies integrity (verified and tampered states)", async () => {
    vi.spyOn(complaintApi, "fetchMyComplaints").mockResolvedValueOnce([]);
    vi.spyOn(firApi, "fetchMyFirs").mockResolvedValueOnce([
      {
        id: "fir-1",
        firId: "FIR-2026-11223344",
        incidentTitle: "UPI Phishing Fraud",
        incidentCategory: "CYBER_FRAUD",
        stationCode: "STN-101",
        status: "UNDER_REVIEW",
        chainSyncStatus: "CONFIRMED",
        isClosed: false,
        registeredAt: "2026-12-01T12:00:00Z",
      },
    ]);

    vi.spyOn(firApi, "fetchFirDetails").mockResolvedValueOnce({
      id: "fir-1",
      firId: "FIR-2026-11223344",
      incidentTitle: "UPI Phishing Fraud",
      incidentCategory: "CYBER_FRAUD",
      incidentLocation: "Bengaluru",
      stationCode: "STN-101",
      status: "UNDER_REVIEW",
      chainSyncStatus: "CONFIRMED",
      isClosed: false,
      currentDataHash:
        "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      registerTxHash:
        "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      registeredAt: "2026-12-01T12:00:00Z",
      registeringOfficer: {
        rank: "Inspector",
        badgeNumber: "B-101",
      },
      investigationRecords: [
        {
          id: "rec-1",
          previousStatus: null,
          newStatus: "REGISTERED",
          notes: "Initial FIR registered",
          createdAt: "2026-12-01T12:00:00Z",
          officer: { rank: "Inspector", badgeNumber: "B-101" },
          txHash:
            "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          blockNumber: 3,
        },
        {
          id: "rec-2",
          previousStatus: "REGISTERED",
          newStatus: "UNDER_REVIEW",
          notes: "Assigned to cyber cell team",
          evidenceSummary: "Bank UTR logs requested",
          createdAt: "2026-12-01T14:00:00Z",
          officer: { rank: "Inspector", badgeNumber: "B-101" },
          txHash:
            "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
          blockNumber: 4,
        },
      ],
    });

    const verifySpy = vi
      .spyOn(firApi, "verifyFirIntegrity")
      .mockResolvedValueOnce({
        firId: "FIR-2026-11223344",
        isVerified: true,
        offChainHash:
          "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        storedHash:
          "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        onChainHash:
          "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        offChainStatus: "UNDER_REVIEW",
        onChainStatus: "UNDER_REVIEW",
        isClosedOffChain: false,
        isClosedOnChain: false,
      })
      .mockResolvedValueOnce({
        firId: "FIR-2026-11223344",
        isVerified: false,
        offChainHash:
          "0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
        storedHash:
          "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        onChainHash:
          "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        offChainStatus: "UNDER_REVIEW",
        onChainStatus: "UNDER_REVIEW",
        isClosedOffChain: false,
        isClosedOnChain: false,
      });

    renderCitizenRoute("/citizen/tracking");

    expect(
      await screen.findByRole("heading", { name: /Track Your FIR/i })
    ).toBeInTheDocument();

    // Empty search validation
    fireEvent.click(screen.getByRole("button", { name: /^Track$/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Enter an FIR ID to track\./i);

    await waitFor(() =>
      expect(screen.getByText("FIR-2026-11223344")).toBeInTheDocument()
    );

    fireEvent.click(screen.getByRole("button", { name: /View Timeline & Verify/i }));

    await waitFor(() =>
      expect(screen.getByText(/Assigned to cyber cell team/i)).toBeInTheDocument()
    );
    expect(screen.getByText(/Bank UTR logs requested/i)).toBeInTheDocument();
    expect(screen.getByText(/FIR Generated/i)).toBeInTheDocument();
    expect(screen.getByText(/Verified on Blockchain/i)).toBeInTheDocument();

    // Verify real QRCodeSVG encodes the actual FIR tracking URL
    const qrFrame = document.querySelector("[data-qr-value]");
    expect(qrFrame).not.toBeNull();
    expect(qrFrame.getAttribute("data-qr-value")).toContain(
      "/citizen/tracking?firId=FIR-2026-11223344"
    );
    expect(qrFrame.querySelector("svg")).not.toBeNull();

    // First verification -> VERIFIED
    fireEvent.click(
      screen.getByRole("button", { name: /Verify Against Blockchain/i })
    );
    await waitFor(() =>
      expect(screen.getByText(/VERIFIED: Record Integrity Confirmed/i)).toBeInTheDocument()
    );

    // Second verification -> TAMPERED
    fireEvent.click(
      screen.getByRole("button", { name: /Verify Against Blockchain/i })
    );
    await waitFor(() =>
      expect(
        screen.getByText(/TAMPERED \/ MISMATCH: Integrity Check Failed/i)
      ).toBeInTheDocument()
    );
    expect(verifySpy).toHaveBeenCalledTimes(2);
  });

  it("handles valid manual FIR search and invalid/unauthorized FIR lookup errors on Track Your FIR", async () => {
    vi.spyOn(complaintApi, "fetchMyComplaints").mockResolvedValueOnce([]);
    vi.spyOn(firApi, "fetchMyFirs").mockResolvedValueOnce([]);

    const fetchDetailSpy = vi
      .spyOn(firApi, "fetchFirDetails")
      .mockRejectedValueOnce(new Error("Citizens may only track their own FIR records."))
      .mockResolvedValueOnce({
        id: "fir-2",
        firId: "FIR-2026-55667788",
        incidentTitle: "Account Takeover",
        incidentCategory: "CYBER_FRAUD",
        incidentLocation: "Pune",
        stationCode: "STN-202",
        status: "CLOSED",
        chainSyncStatus: "CONFIRMED",
        isClosed: true,
        currentDataHash:
          "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
        registeredAt: "2026-12-02T10:00:00Z",
        complaint: { complaintNumber: "CMP-2026-44556677", status: "CONVERTED_TO_FIR" },
        registeringOfficer: { rank: "Inspector", badgeNumber: "B-202" },
        investigationRecords: [
          {
            id: "rec-a",
            previousStatus: null,
            newStatus: "REGISTERED",
            notes: "FIR created",
            createdAt: "2026-12-02T10:00:00Z",
            officer: { rank: "Inspector", badgeNumber: "B-202" },
          },
        ],
      });

    renderCitizenRoute("/citizen/tracking");

    const input = await screen.findByLabelText(/FIR ID/i);
    fireEvent.change(input, { target: { value: "FIR-2026-OTHER999" } });
    fireEvent.click(screen.getByRole("button", { name: /^Track$/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Citizens may only track their own FIR records\./i
      )
    );

    fireEvent.change(input, { target: { value: "FIR-2026-55667788" } });
    fireEvent.click(screen.getByRole("button", { name: /^Track$/i }));

    await waitFor(() =>
      expect(screen.getByText(/Complaint Registered/i)).toBeInTheDocument()
    );
    expect(screen.getByText(/Ref: CMP-2026-44556677/i)).toBeInTheDocument();

    const qrFrame = document.querySelector("[data-qr-value]");
    expect(qrFrame.getAttribute("data-qr-value")).toContain(
      "/citizen/tracking?firId=FIR-2026-55667788"
    );
    expect(fetchDetailSpy).toHaveBeenCalledTimes(2);
  });
});
