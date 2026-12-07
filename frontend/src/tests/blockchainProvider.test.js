import { afterEach, describe, expect, it, vi } from "vitest";
import { ethers } from "ethers";
import { getReadContract } from "../services/blockchainService";

afterEach(() => {
  delete window.ethereum;
  vi.restoreAllMocks();
});

describe("Blockchain read provider selection", () => {
  it("uses MetaMask on the configured network", async () => {
    window.ethereum = {
      request: vi.fn().mockResolvedValue("0x7a69"),
    };

    const contract = await getReadContract();

    expect(contract.runner).toBeInstanceOf(ethers.BrowserProvider);
  });

  it("uses configured RPC on the wrong MetaMask network", async () => {
    window.ethereum = {
      request: vi.fn().mockResolvedValue("0x1"),
    };

    const contract = await getReadContract();

    expect(contract.runner).toBeInstanceOf(ethers.JsonRpcProvider);
  });

  it("uses configured RPC when MetaMask is unavailable", async () => {
    delete window.ethereum;

    const contract = await getReadContract();

    expect(contract.runner).toBeInstanceOf(ethers.JsonRpcProvider);
  });
});
