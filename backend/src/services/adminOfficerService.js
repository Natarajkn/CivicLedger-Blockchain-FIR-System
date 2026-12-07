const AppError = require("../utils/AppError");
const { hashPassword } = require("../utils/password");
const {
  assertNonEmptyString,
  validateEmail,
  validatePassword,
  validateOptionalPhone,
  validateWalletAddress,
  validateOptionalTxHash,
  validateUuid,
  sanitizeUser,
} = require("../utils/validators");
const { findUserByEmail } = require("../repositories/userRepository");
const {
  createOfficerAccount,
  findOfficerByIdentifier,
  findOfficerConflicts,
  findOfficerByTxHash,
  listOfficers,
  updateOfficerAuthorization,
} = require("../repositories/officerRepository");
const blockchainService = require("./blockchainService");

function formatOfficerResponse(profileWithUser) {
  const { user, ...profile } = profileWithUser;
  return {
    ...profile,
    user: sanitizeUser(user),
  };
}

async function createOfficer(payload) {
  if (!payload || typeof payload !== "object") {
    throw new AppError("Request body is required.", 400, "VALIDATION_ERROR");
  }

  if ("privateKey" in payload || "mnemonic" in payload) {
    throw new AppError(
      "Wallet private keys or mnemonics must never be submitted to or stored on the backend.",
      400,
      "PRIVATE_KEY_REJECTED"
    );
  }

  const email = validateEmail(payload.email);
  const password = validatePassword(payload.password, { checkComplexity: true });
  const fullName = assertNonEmptyString(payload.fullName, "fullName", {
    min: 2,
    max: 120,
  });
  const phone = validateOptionalPhone(payload.phone);
  const badgeNumber = assertNonEmptyString(payload.badgeNumber, "badgeNumber", {
    min: 2,
    max: 60,
  });
  const rank = assertNonEmptyString(payload.rank, "rank", { min: 2, max: 60 });
  const stationName = assertNonEmptyString(payload.stationName, "stationName", {
    min: 2,
    max: 120,
  });
  const stationCode = assertNonEmptyString(payload.stationCode, "stationCode", {
    min: 2,
    max: 40,
  }).toUpperCase();
  const walletAddress = validateWalletAddress(payload.walletAddress);
  const authorizeImmediately = Boolean(payload.isChainAuthorized);
  const authorizedTxHash = validateOptionalTxHash(
    payload.authorizedTxHash,
    "authorizedTxHash"
  );

  if (authorizeImmediately && !authorizedTxHash) {
    throw new AppError(
      "authorizedTxHash is required when creating an immediately authorized officer.",
      400,
      "VALIDATION_ERROR",
      { field: "authorizedTxHash" }
    );
  }

  const existingUser = await findUserByEmail(email);
  if (existingUser) {
    throw new AppError("An account with this email already exists.", 409, "EMAIL_IN_USE");
  }

  const conflict = await findOfficerConflicts({ badgeNumber, walletAddress });
  if (conflict) {
    if (conflict.badgeNumber === badgeNumber) {
      throw new AppError("Badge number is already registered.", 409, "BADGE_IN_USE");
    }
    throw new AppError(
      "Wallet address is already assigned to another officer.",
      409,
      "WALLET_IN_USE"
    );
  }

  let verifiedAuthTxHash = null;
  if (authorizeImmediately) {
    const existingTx = await findOfficerByTxHash(authorizedTxHash);
    if (existingTx) {
      throw new AppError(
        "This blockchain transaction hash has already been processed.",
        409,
        "TX_ALREADY_PROCESSED"
      );
    }
    const verifiedTx = await blockchainService.verifyOfficerAuthorizationTransaction({
      txHash: authorizedTxHash,
      expectedOfficerWallet: walletAddress,
      expectedChainId: payload.chainId,
    });
    verifiedAuthTxHash = verifiedTx.txHash;
  }

  const passwordHash = await hashPassword(password);
  const created = await createOfficerAccount({
    email,
    passwordHash,
    fullName,
    phone,
    badgeNumber,
    rank,
    stationName,
    stationCode,
    walletAddress,
    isChainAuthorized: authorizeImmediately,
    authorizedTxHash: verifiedAuthTxHash,
  });

  return sanitizeUser(created);
}

async function getAllOfficers() {
  const officers = await listOfficers();
  return officers.map(formatOfficerResponse);
}

async function getOfficerById(officerIdentifier) {
  const id = validateUuid(officerIdentifier, "officerId");
  const officer = await findOfficerByIdentifier(id);
  if (!officer) {
    throw new AppError("Police officer account not found.", 404, "OFFICER_NOT_FOUND");
  }
  return formatOfficerResponse(officer);
}

async function authorizeOfficerAccount(officerIdentifier, payload = {}) {
  const id = validateUuid(officerIdentifier, "officerId");
  const authorizedTxHash = validateOptionalTxHash(
    payload?.authorizedTxHash,
    "authorizedTxHash"
  );
  if (!authorizedTxHash) {
    throw new AppError(
      "authorizedTxHash is required to authorize a police officer.",
      400,
      "VALIDATION_ERROR",
      { field: "authorizedTxHash" }
    );
  }

  const officer = await findOfficerByIdentifier(id);
  if (!officer) {
    throw new AppError("Police officer account not found.", 404, "OFFICER_NOT_FOUND");
  }

  if (officer.isChainAuthorized) {
    throw new AppError(
      "Police officer account is already authorized.",
      409,
      "OFFICER_ALREADY_AUTHORIZED"
    );
  }

  const replayedTx = await findOfficerByTxHash(authorizedTxHash);
  if (replayedTx) {
    throw new AppError(
      "This blockchain transaction hash has already been processed.",
      409,
      "TX_ALREADY_PROCESSED"
    );
  }

  const verifiedTx = await blockchainService.verifyOfficerAuthorizationTransaction({
    txHash: authorizedTxHash,
    expectedOfficerWallet: officer.walletAddress,
    expectedChainId: payload?.chainId,
  });

  const updated = await updateOfficerAuthorization(officer.id, {
    isChainAuthorized: true,
    authorizedTxHash: verifiedTx.txHash,
    revokedTxHash: officer.revokedTxHash,
  });

  return formatOfficerResponse(updated);
}

async function revokeOfficerAccount(officerIdentifier, payload = {}) {
  const id = validateUuid(officerIdentifier, "officerId");
  const revokedTxHash = validateOptionalTxHash(payload?.revokedTxHash, "revokedTxHash");
  if (!revokedTxHash) {
    throw new AppError(
      "revokedTxHash is required to revoke a police officer.",
      400,
      "VALIDATION_ERROR",
      { field: "revokedTxHash" }
    );
  }

  const officer = await findOfficerByIdentifier(id);
  if (!officer) {
    throw new AppError("Police officer account not found.", 404, "OFFICER_NOT_FOUND");
  }

  if (!officer.isChainAuthorized) {
    throw new AppError(
      "Police officer account is not currently authorized.",
      409,
      "OFFICER_NOT_AUTHORIZED"
    );
  }

  const replayedTx = await findOfficerByTxHash(revokedTxHash);
  if (replayedTx) {
    throw new AppError(
      "This blockchain transaction hash has already been processed.",
      409,
      "TX_ALREADY_PROCESSED"
    );
  }

  const verifiedTx = await blockchainService.verifyOfficerRevocationTransaction({
    txHash: revokedTxHash,
    expectedOfficerWallet: officer.walletAddress,
    expectedChainId: payload?.chainId,
  });

  const updated = await updateOfficerAuthorization(officer.id, {
    isChainAuthorized: false,
    authorizedTxHash: officer.authorizedTxHash,
    revokedTxHash: verifiedTx.txHash,
  });

  return formatOfficerResponse(updated);
}

module.exports = {
  createOfficer,
  getAllOfficers,
  getOfficerById,
  authorizeOfficerAccount,
  revokeOfficerAccount,
};
