const { ethers } = require("ethers");
const { getReadOnlyBlockchain } = require("../config/blockchain");
const AppError = require("../utils/AppError");
const { INDEX_TO_FIR_STATUS } = require("../utils/firStatus");

function mapRpcError(error, fallbackMessage) {
  if (error instanceof AppError) {
    return error;
  }
  return new AppError(
    `${fallbackMessage}: ${error?.shortMessage || error?.message || "RPC error"}`,
    503,
    "BLOCKCHAIN_UNAVAILABLE"
  );
}

/**
 * Checks whether a police officer's wallet address is authorized on FIRManagement.sol.
 */
async function isOfficerAuthorizedOnChain(walletAddress) {
  const { contract } = getReadOnlyBlockchain();
  const normalizedAddress = ethers.getAddress(walletAddress);
  try {
    return await contract.authorizedOfficers(normalizedAddress);
  } catch (error) {
    throw mapRpcError(error, "Unable to verify officer authorization on-chain");
  }
}

/**
 * Reads an FIR record directly from FIRManagement.sol via getFIR(firId).
 */
async function getFirOnChain(firId) {
  const { contract } = getReadOnlyBlockchain();
  try {
    const result = await contract.getFIR(firId);
    const statusIndex = Number(result.status ?? result[2]);
    return {
      firId: result.id ?? result[0],
      dataHash: result.dataHash ?? result[1],
      statusIndex,
      status: INDEX_TO_FIR_STATUS[statusIndex] || "UNKNOWN",
      registeredAt: Number(result.registeredAt ?? result[3]),
      updatedAt: Number(result.updatedAt ?? result[4]),
      registeredBy: ethers.getAddress(result.registeredBy ?? result[5]),
      updatedBy: ethers.getAddress(result.updatedBy ?? result[6]),
      isClosed: Boolean(result.isClosed ?? result[7]),
    };
  } catch (error) {
    if (error?.data) {
      try {
        const parsedError = contract.interface.parseError(error.data);
        if (parsedError?.name === "FIRNotFound") {
          return null;
        }
      } catch (_ignore) {
        // Fall through to RPC error handling
      }
    }
    if (String(error?.message || "").includes("FIRNotFound")) {
      return null;
    }
    throw mapRpcError(error, "Unable to query FIR record on-chain");
  }
}

/**
 * Verifies a candidate SHA-256 hash against the smart contract via verifyRecordHash.
 */
async function verifyRecordHashOnChain(firId, candidateHash) {
  const { contract } = getReadOnlyBlockchain();
  try {
    return Boolean(await contract.verifyRecordHash(firId, candidateHash));
  } catch (error) {
    if (error?.data) {
      try {
        const parsedError = contract.interface.parseError(error.data);
        if (parsedError?.name === "FIRNotFound") {
          return null;
        }
      } catch (_ignore) {
        // Fall through
      }
    }
    throw mapRpcError(error, "Unable to verify record hash on-chain");
  }
}

async function getContractAdminOnChain() {
  const { contract } = getReadOnlyBlockchain();
  try {
    return ethers.getAddress(await contract.admin());
  } catch (error) {
    throw mapRpcError(error, "Unable to read contract admin address on-chain");
  }
}

async function fetchAndValidateReceipt(
  txHash,
  expectedSignerWallet,
  { expectedChainId, signerMismatchMessage } = {}
) {
  const { provider, contract, contractAddress, chainId } = getReadOnlyBlockchain();
  const normalizedContract = ethers.getAddress(contractAddress);
  const normalizedSigner = ethers.getAddress(expectedSignerWallet);

  if (expectedChainId !== undefined && expectedChainId !== null) {
    const parsedClientChain = Number(expectedChainId);
    if (!Number.isInteger(parsedClientChain) || parsedClientChain !== chainId) {
      throw new AppError(
        `Requested chain ID (${expectedChainId}) does not match configured network (${chainId}).`,
        400,
        "TX_CHAIN_MISMATCH"
      );
    }
  }

  let rpcChainIdHex;
  let tx;
  let receipt;
  try {
    [rpcChainIdHex, tx, receipt] = await Promise.all([
      provider.send("eth_chainId", []),
      provider.getTransaction(txHash),
      provider.getTransactionReceipt(txHash),
    ]);
  } catch (error) {
    throw mapRpcError(error, "Unable to fetch transaction receipt from blockchain");
  }

  const actualRpcChainId = parseInt(rpcChainIdHex, 16);
  if (actualRpcChainId !== chainId) {
    throw new AppError(
      `Connected blockchain RPC chain ID (${actualRpcChainId}) does not match configured chain ID (${chainId}).`,
      400,
      "TX_CHAIN_MISMATCH"
    );
  }

  if (!tx || !receipt) {
    throw new AppError(
      "Blockchain transaction receipt was not found or is not yet mined.",
      400,
      "TX_NOT_FOUND"
    );
  }

  if (
    tx.chainId !== undefined &&
    tx.chainId !== null &&
    Number(tx.chainId) !== 0 &&
    Number(tx.chainId) !== chainId
  ) {
    throw new AppError(
      `Transaction chain ID (${tx.chainId}) does not match configured network (${chainId}).`,
      400,
      "TX_CHAIN_MISMATCH"
    );
  }

  if (receipt.status !== 1) {
    throw new AppError(
      "Blockchain transaction reverted and was not accepted on-chain.",
      400,
      "TX_REVERTED"
    );
  }

  if (!receipt.to || ethers.getAddress(receipt.to) !== normalizedContract) {
    throw new AppError(
      "Transaction target does not match the deployed FIRManagement contract.",
      400,
      "TX_CONTRACT_MISMATCH"
    );
  }

  if (!tx.from || ethers.getAddress(tx.from) !== normalizedSigner) {
    throw new AppError(
      signerMismatchMessage ||
        "Transaction signer does not match the authenticated officer's MetaMask wallet.",
      403,
      "TX_SIGNER_MISMATCH"
    );
  }

  const parsedEvents = [];
  for (const log of receipt.logs) {
    if (!log.address || ethers.getAddress(log.address) !== normalizedContract) {
      continue;
    }
    try {
      const parsed = contract.interface.parseLog({
        topics: log.topics,
        data: log.data,
      });
      if (parsed) {
        parsedEvents.push(parsed);
      }
    } catch (_ignore) {
      // Ignore unrecognized logs
    }
  }

  return {
    tx,
    receipt,
    contract,
    contractAddress: normalizedContract,
    chainId,
    parsedEvents,
  };
}

/**
 * Verifies a MetaMask registerFIR transaction receipt and FIRRegistered event.
 */
async function verifyRegistrationTransaction({
  txHash,
  expectedOfficerWallet,
  expectedFirId,
  expectedDataHash,
}) {
  const { receipt, parsedEvents } = await fetchAndValidateReceipt(
    txHash,
    expectedOfficerWallet
  );
  const normalizedSigner = ethers.getAddress(expectedOfficerWallet);

  const event = parsedEvents.find((evt) => evt.name === "FIRRegistered");
  if (!event) {
    throw new AppError(
      "Transaction did not emit a FIRRegistered event.",
      400,
      "TX_EVENT_MISSING"
    );
  }

  const emittedFirId = event.args.firId ?? event.args[0];
  const emittedHash = (event.args.dataHash ?? event.args[1]).toLowerCase();
  const emittedOfficer = ethers.getAddress(event.args.officer ?? event.args[2]);

  if (
    emittedFirId !== expectedFirId ||
    emittedHash !== expectedDataHash.toLowerCase() ||
    emittedOfficer !== normalizedSigner
  ) {
    throw new AppError(
      "FIRRegistered event arguments do not match the off-chain FIR record.",
      400,
      "TX_EVENT_MISMATCH"
    );
  }

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    timestamp: Number(event.args.timestamp ?? event.args[3]),
  };
}

/**
 * Verifies a MetaMask updateFIRStatus transaction receipt and FIRStatusUpdated event.
 */
async function verifyStatusUpdateTransaction({
  txHash,
  expectedOfficerWallet,
  expectedFirId,
  expectedPreviousStatusIndex,
  expectedNewStatusIndex,
  expectedDataHash,
}) {
  const { receipt, parsedEvents } = await fetchAndValidateReceipt(
    txHash,
    expectedOfficerWallet
  );
  const normalizedSigner = ethers.getAddress(expectedOfficerWallet);

  const event = parsedEvents.find((evt) => evt.name === "FIRStatusUpdated");
  if (!event) {
    throw new AppError(
      "Transaction did not emit a FIRStatusUpdated event.",
      400,
      "TX_EVENT_MISSING"
    );
  }

  const emittedFirId = event.args.firId ?? event.args[0];
  const emittedPrev = Number(event.args.previousStatus ?? event.args[1]);
  const emittedNext = Number(event.args.newStatus ?? event.args[2]);
  const emittedHash = (event.args.dataHash ?? event.args[3]).toLowerCase();
  const emittedOfficer = ethers.getAddress(event.args.officer ?? event.args[4]);

  if (
    emittedFirId !== expectedFirId ||
    emittedPrev !== expectedPreviousStatusIndex ||
    emittedNext !== expectedNewStatusIndex ||
    emittedHash !== expectedDataHash.toLowerCase() ||
    emittedOfficer !== normalizedSigner
  ) {
    throw new AppError(
      "FIRStatusUpdated event arguments do not match the expected status transition.",
      400,
      "TX_EVENT_MISMATCH"
    );
  }

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    timestamp: Number(event.args.timestamp ?? event.args[5]),
  };
}

/**
 * Verifies a MetaMask closeFIR transaction receipt and FIRClosed event.
 */
async function verifyClosureTransaction({
  txHash,
  expectedOfficerWallet,
  expectedFirId,
  expectedFinalHash,
}) {
  const { receipt, parsedEvents } = await fetchAndValidateReceipt(
    txHash,
    expectedOfficerWallet
  );
  const normalizedSigner = ethers.getAddress(expectedOfficerWallet);

  const event = parsedEvents.find((evt) => evt.name === "FIRClosed");
  if (!event) {
    throw new AppError(
      "Transaction did not emit a FIRClosed event.",
      400,
      "TX_EVENT_MISSING"
    );
  }

  const emittedFirId = event.args.firId ?? event.args[0];
  const emittedHash = (event.args.finalDataHash ?? event.args[1]).toLowerCase();
  const emittedOfficer = ethers.getAddress(event.args.officer ?? event.args[2]);

  if (
    emittedFirId !== expectedFirId ||
    emittedHash !== expectedFinalHash.toLowerCase() ||
    emittedOfficer !== normalizedSigner
  ) {
    throw new AppError(
      "FIRClosed event arguments do not match the expected closure hash.",
      400,
      "TX_EVENT_MISMATCH"
    );
  }

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    timestamp: Number(event.args.timestamp ?? event.args[3]),
  };
}

/**
 * Verifies an admin MetaMask `authorizeOfficer` transaction receipt, OfficerAuthorized event,
 * officer wallet match, and live on-chain authorization state.
 */
async function verifyOfficerAuthorizationTransaction({
  txHash,
  expectedOfficerWallet,
  expectedChainId,
}) {
  const onChainAdmin = await getContractAdminOnChain();
  const { receipt, parsedEvents } = await fetchAndValidateReceipt(
    txHash,
    onChainAdmin,
    {
      expectedChainId,
      signerMismatchMessage:
        "Transaction signer does not match the FIRManagement smart contract admin.",
    }
  );

  const event = parsedEvents.find((evt) => evt.name === "OfficerAuthorized");
  if (!event) {
    throw new AppError(
      "Transaction did not emit an OfficerAuthorized event.",
      400,
      "TX_EVENT_MISSING"
    );
  }

  const normalizedOfficer = ethers.getAddress(expectedOfficerWallet);
  const emittedOfficer = ethers.getAddress(event.args.officer ?? event.args[0]);
  const emittedAdmin = ethers.getAddress(event.args.authorizedBy ?? event.args[1]);

  if (emittedOfficer !== normalizedOfficer || emittedAdmin !== onChainAdmin) {
    throw new AppError(
      "OfficerAuthorized event arguments do not match the expected officer wallet or contract admin.",
      400,
      "TX_EVENT_MISMATCH"
    );
  }

  const isAuthorizedOnChain = await isOfficerAuthorizedOnChain(normalizedOfficer);
  if (!isAuthorizedOnChain) {
    throw new AppError(
      "Officer wallet is not currently authorized on FIRManagement.sol.",
      409,
      "OFFICER_NOT_AUTHORIZED_ON_CHAIN"
    );
  }

  return {
    txHash: receipt.hash.toLowerCase(),
    blockNumber: Number(receipt.blockNumber),
    officerWallet: emittedOfficer,
    adminWallet: emittedAdmin,
  };
}

/**
 * Verifies an admin MetaMask `revokeOfficer` transaction receipt, OfficerRevoked event,
 * officer wallet match, and live on-chain revocation state.
 */
async function verifyOfficerRevocationTransaction({
  txHash,
  expectedOfficerWallet,
  expectedChainId,
}) {
  const onChainAdmin = await getContractAdminOnChain();
  const { receipt, parsedEvents } = await fetchAndValidateReceipt(
    txHash,
    onChainAdmin,
    {
      expectedChainId,
      signerMismatchMessage:
        "Transaction signer does not match the FIRManagement smart contract admin.",
    }
  );

  const event = parsedEvents.find((evt) => evt.name === "OfficerRevoked");
  if (!event) {
    throw new AppError(
      "Transaction did not emit an OfficerRevoked event.",
      400,
      "TX_EVENT_MISSING"
    );
  }

  const normalizedOfficer = ethers.getAddress(expectedOfficerWallet);
  const emittedOfficer = ethers.getAddress(event.args.officer ?? event.args[0]);
  const emittedAdmin = ethers.getAddress(event.args.revokedBy ?? event.args[1]);

  if (emittedOfficer !== normalizedOfficer || emittedAdmin !== onChainAdmin) {
    throw new AppError(
      "OfficerRevoked event arguments do not match the expected officer wallet or contract admin.",
      400,
      "TX_EVENT_MISMATCH"
    );
  }

  const isAuthorizedOnChain = await isOfficerAuthorizedOnChain(normalizedOfficer);
  if (isAuthorizedOnChain) {
    throw new AppError(
      "Officer wallet is still authorized on FIRManagement.sol.",
      409,
      "OFFICER_STILL_AUTHORIZED_ON_CHAIN"
    );
  }

  return {
    txHash: receipt.hash.toLowerCase(),
    blockNumber: Number(receipt.blockNumber),
    officerWallet: emittedOfficer,
    adminWallet: emittedAdmin,
  };
}

module.exports = {
  getContractAdminOnChain,
  isOfficerAuthorizedOnChain,
  getFirOnChain,
  verifyRecordHashOnChain,
  verifyOfficerAuthorizationTransaction,
  verifyOfficerRevocationTransaction,
  verifyRegistrationTransaction,
  verifyStatusUpdateTransaction,
  verifyClosureTransaction,
};
