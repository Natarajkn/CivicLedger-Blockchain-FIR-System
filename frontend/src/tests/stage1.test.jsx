import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ethers } from "ethers";
import firAbi from "../abi/FIRManagement.abi.json";
import {
  apiClient,
  ApiClientError,
  setStoredToken,
  getStoredToken,
} from "../services/apiClient";
import { decodeBlockchainError, hasMetaMask } from "../services/blockchainService";
import { AuthProvider, getRoleDashboardPath, useAuth } from "../context/AuthContext";
import { WalletProvider, useWallet } from "../context/WalletContext";
import * as authApi from "../services/authApi";

describe("Stage 1 Core Services & Contexts", () => {
  it("loads extracted FIRManagement ABI without private key artifacts", () => {
    expect(Array.isArray(firAbi)).toBe(true);
    const fnNames = firAbi.filter((e) => e.type === "function").map((e) => e.name);
    expect(fnNames).toEqual(
      expect.arrayContaining([
        "authorizeOfficer",
        "revokeOfficer",
        "registerFIR",
        "updateFIRStatus",
        "closeFIR",
        "getFIR",
        "verifyRecordHash",
      ])
    );
  });

  it("manages JWT token storage and attaches Bearer header in Axios interceptor", async () => {
    setStoredToken("sample.jwt.token");
    expect(getStoredToken()).toBe("sample.jwt.token");

    const requestHandler = apiClient.interceptors.request.handlers[0].fulfilled;
    const reqConfig = requestHandler({ headers: {} });
    expect(reqConfig.headers.Authorization).toBe("Bearer sample.jwt.token");

    const responseRejectHandler = apiClient.interceptors.response.handlers[0].rejected;
    await expect(
      responseRejectHandler({
        response: {
          status: 403,
          data: { error: { code: "FORBIDDEN", message: "Access denied" } },
        },
      })
    ).rejects.toMatchObject({
      name: "ApiClientError",
      status: 403,
      code: "FORBIDDEN",
      message: "Access denied",
    });

    expect(new ApiClientError("x", { status: 400 })).toBeInstanceOf(Error);
  });

  it("decodes MetaMask rejections and FIRManagement Solidity custom errors", () => {
    expect(decodeBlockchainError({ code: 4001 })).toBe(
      "MetaMask request was rejected by the user."
    );
    expect(decodeBlockchainError({ code: "ACTION_REJECTED" })).toBe(
      "MetaMask request was rejected by the user."
    );

    const iface = new ethers.Interface(firAbi);
    const encodedUnauthorized = iface.encodeErrorResult("UnauthorizedOfficer", [
      "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    ]);
    expect(decodeBlockchainError({ data: encodedUnauthorized })).toBe(
      "Connected MetaMask wallet is not an authorized police officer on-chain."
    );

    const encodedDuplicate = iface.encodeErrorResult("DuplicateFIR", ["FIR-2026-0001"]);
    expect(decodeBlockchainError({ data: encodedDuplicate })).toBe(
      "An FIR with this ID is already registered on the blockchain."
    );
  });

  it("maps roles to dashboard routes and hydrates AuthContext", async () => {
    expect(getRoleDashboardPath("ADMIN")).toBe("/admin");
    expect(getRoleDashboardPath("POLICE_OFFICER")).toBe("/officer");
    expect(getRoleDashboardPath("CITIZEN")).toBe("/citizen");

    vi.spyOn(authApi, "loginUser").mockResolvedValueOnce({
      token: "test-jwt",
      user: { id: "u1", email: "citizen@example.com", role: "CITIZEN" },
    });

    function AuthProbe() {
      const { user, isAuthenticated, login, logout } = useAuth();
      return (
        <div>
          <span data-testid="auth-status">
            {isAuthenticated ? `${user.email}:${user.role}` : "guest"}
          </span>
          <button
            type="button"
            onClick={() => login({ email: "citizen@example.com", password: "Password1" })}
          >
            Login
          </button>
          <button type="button" onClick={logout}>
            Logout
          </button>
        </div>
      );
    }

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    expect(screen.getByTestId("auth-status")).toHaveTextContent("guest");
    fireEvent.click(screen.getByText("Login"));
    await waitFor(() =>
      expect(screen.getByTestId("auth-status")).toHaveTextContent(
        "citizen@example.com:CITIZEN"
      )
    );
    expect(getStoredToken()).toBe("test-jwt");

    fireEvent.click(screen.getByText("Logout"));
    expect(screen.getByTestId("auth-status")).toHaveTextContent("guest");
    expect(getStoredToken()).toBeNull();
  });

  it("detects MetaMask provider and connects wallet in WalletContext", async () => {
    const mockAddress = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
    const listeners = {};
    window.ethereum = {
      request: vi.fn(async ({ method }) => {
        if (method === "eth_accounts") return [];
        if (method === "eth_requestAccounts") return [mockAddress];
        if (method === "eth_chainId") return "0x7a69";
        return null;
      }),
      on: vi.fn((evt, cb) => {
        listeners[evt] = cb;
      }),
      removeListener: vi.fn(),
    };

    expect(hasMetaMask()).toBe(true);

    function WalletProbe() {
      const { account, chainId, isCorrectChain, connectWallet } = useWallet();
      return (
        <div>
          <span data-testid="wallet-info">
            {account ? `${account}:${chainId}:${isCorrectChain}` : "disconnected"}
          </span>
          <button type="button" onClick={connectWallet}>
            Connect
          </button>
        </div>
      );
    }

    render(
      <WalletProvider>
        <WalletProbe />
      </WalletProvider>
    );

    fireEvent.click(screen.getByText("Connect"));
    await waitFor(() =>
      expect(screen.getByTestId("wallet-info")).toHaveTextContent(
        `${mockAddress}:31337:true`
      )
    );
  });
});
