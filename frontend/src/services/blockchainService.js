import { ethers } from "ethers";
import firManagementAbi from "../abi/FIRManagement.abi.json";
import { CHAIN_ID_HEX, env } from "../config/env";

const contractInterface = new ethers.Interface(firManagementAbi);

const CUSTOM_ERROR_MESSAGES = {
  UnauthorizedAdmin: "Connected MetaMask wallet is not the smart contract admin.",
  UnauthorizedOfficer:
    "Connected MetaMask wallet is not an authorized police officer on-chain.",
  InvalidAddress: "Invalid Ethereum wallet address provided.",
  OfficerAlreadyAuthorized: "This officer wallet is already authorized on-chain.",
  OfficerNotAuthorized: "This officer wallet is not currently authorized on-chain.",
  EmptyFIRId: "FIR ID cannot be empty.",
  ZeroDataHash: "Canonical SHA-256 hash cannot be zero.",
  DuplicateFIR: "An FIR with this ID is already registered on the blockchain.",
  FIRNotFound: "FIR record was not found on the blockchain.",
  FIRAlreadyClosed: "This FIR is already closed on the blockchain.",
  InvalidStatusTransition:
    "Requested FIR status transition is invalid under smart contract rules.",
};

export function hasMetaMask() {
  return typeof window !== "undefined" && typeof window.ethereum !== "undefined";
}

export function decodeBlockchainError(error) {
  if (!error) {
    return "An unknown blockchain error occurred.";
  }

  if (
    error.code === 4001 ||
    error.code === "ACTION_REJECTED" ||
    error?.info?.error?.code === 4001
  ) {
    return "MetaMask request was rejected by the user.";
  }

  const revertData =
    error?.data || error?.info?.error?.data || error?.error?.data || null;

  if (typeof revertData === "string" && revertData.startsWith("0x")) {
    try {
      const parsed = contractInterface.parseError(revertData);
      if (parsed?.name && CUSTOM_ERROR_MESSAGES[parsed.name]) {
        return CUSTOM_ERROR_MESSAGES[parsed.name];
      }
      if (parsed?.name) {
        return `Smart contract error: ${parsed.name}`;
      }
    } catch {
      // Fall through to message inspection
    }
  }

  if (error?.revert?.name && CUSTOM_ERROR_MESSAGES[error.revert.name]) {
    return CUSTOM_ERROR_MESSAGES[error.revert.name];
  }

  if (error?.reason) {
    return error.reason;
  }

  return error?.shortMessage || error?.message || "Blockchain transaction failed.";
}

export function getBrowserProvider() {
  if (!hasMetaMask()) {
    throw new Error("MetaMask extension is not detected in this browser.");
  }
  return new ethers.BrowserProvider(window.ethereum);
}

export async function getConnectedWalletState() {
  if (!hasMetaMask()) {
    return { account: null, chainId: null };
  }

  const accounts = await window.ethereum.request({ method: "eth_accounts" });
  const chainHex = await window.ethereum.request({ method: "eth_chainId" });
  const account = accounts?.[0] ? ethers.getAddress(accounts[0]) : null;
  const chainId = chainHex ? parseInt(chainHex, 16) : null;

  return { account, chainId };
}

export async function requestMetaMaskConnection() {
  if (!hasMetaMask()) {
    throw new Error(
      "MetaMask is required for wallet signing. Please install MetaMask and try again."
    );
  }

  try {
    const accounts = await window.ethereum.request({
      method: "eth_requestAccounts",
    });
    const chainHex = await window.ethereum.request({ method: "eth_chainId" });

    return {
      account: accounts?.[0] ? ethers.getAddress(accounts[0]) : null,
      chainId: chainHex ? parseInt(chainHex, 16) : null,
    };
  } catch (error) {
    throw new Error(decodeBlockchainError(error));
  }
}

export async function switchToConfiguredNetwork() {
  if (!hasMetaMask()) {
    throw new Error("MetaMask is not available.");
  }

  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: CHAIN_ID_HEX }],
    });
  } catch (switchError) {
    if (switchError?.code === 4902) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: CHAIN_ID_HEX,
            chainName: env.chainName,
            rpcUrls: [env.rpcUrl],
            nativeCurrency: {
              name: "ETH",
              symbol: "ETH",
              decimals: 18,
            },
          },
        ],
      });
      return;
    }
    throw new Error(decodeBlockchainError(switchError));
  }
}

export async function executeContractTransaction({
  method,
  args = [],
  expectedSigner = null,
}) {
  const provider = getBrowserProvider();
  const network = await provider.getNetwork();
  const activeChainId = Number(network.chainId);

  if (activeChainId !== env.chainId) {
    throw new Error(
      `Wrong MetaMask network (chain ID ${activeChainId}). Switch to ${env.chainName} (chain ID ${env.chainId}).`
    );
  }

  const signer = await provider.getSigner();
  const signerAddress = ethers.getAddress(await signer.getAddress());

  if (
    expectedSigner &&
    ethers.getAddress(expectedSigner) !== signerAddress
  ) {
    throw new Error(
      `Connected wallet (${signerAddress}) does not match required wallet (${ethers.getAddress(expectedSigner)}).`
    );
  }

  try {
    const contract = new ethers.Contract(
      env.contractAddress,
      firManagementAbi,
      signer
    );
    const tx = await contract[method](...args);
    const receipt = await tx.wait();

    if (!receipt || receipt.status !== 1) {
      throw new Error("Blockchain transaction reverted on-chain.");
    }

    return {
      txHash: receipt.hash,
      blockNumber: Number(receipt.blockNumber),
      signerAddress,
      receipt,
    };
  } catch (error) {
    throw new Error(decodeBlockchainError(error));
  }
}

export async function getReadContract() {
  if (hasMetaMask()) {
    try {
      const chainHex = await window.ethereum.request({
        method: "eth_chainId",
      });
      const activeChainId = chainHex ? parseInt(chainHex, 16) : null;

      if (activeChainId === env.chainId) {
        const provider = new ethers.BrowserProvider(window.ethereum);
        return new ethers.Contract(
          env.contractAddress,
          firManagementAbi,
          provider
        );
      }
    } catch {
      // Use the configured RPC provider if MetaMask cannot provide its network.
    }
  }

  const provider = new ethers.JsonRpcProvider(env.rpcUrl, env.chainId, {
    staticNetwork: true,
    cacheTimeout: -1,
  });

  return new ethers.Contract(
    env.contractAddress,
    firManagementAbi,
    provider
  );
}

export async function isOfficerAuthorizedOnChain(walletAddress) {
  const contract = await getReadContract();
  return contract.authorizedOfficers(ethers.getAddress(walletAddress));
}

export async function getOnChainAdmin() {
  const contract = await getReadContract();
  return ethers.getAddress(await contract.admin());
}

export async function getFirOnChain(firId) {
  const contract = await getReadContract();
  const record = await contract.getFIR(firId);
  return {
    id: record[0],
    dataHash: record[1],
    statusIndex: Number(record[2]),
    registeredAt: Number(record[3]),
    updatedAt: Number(record[4]),
    registeredBy: ethers.getAddress(record[5]),
    updatedBy: ethers.getAddress(record[6]),
    isClosed: Boolean(record[7]),
  };
}

export async function verifyRecordHashOnChain(firId, dataHash) {
  const contract = await getReadContract();
  return Boolean(await contract.verifyRecordHash(firId, dataHash));
}
