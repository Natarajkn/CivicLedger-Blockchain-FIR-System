const { ethers } = require("ethers");
const AppError = require("./AppError");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9\s\-()]{7,20}$/;
const TX_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertNonEmptyString(value, fieldName, { min = 1, max = 255 } = {}) {
  if (typeof value !== "string") {
    throw new AppError(`${fieldName} must be a string.`, 400, "VALIDATION_ERROR", {
      field: fieldName,
    });
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new AppError(
      `${fieldName} must be between ${min} and ${max} characters.`,
      400,
      "VALIDATION_ERROR",
      { field: fieldName }
    );
  }
  return trimmed;
}

function validateEmail(email) {
  const normalized = assertNonEmptyString(email, "email", { min: 5, max: 254 }).toLowerCase();
  if (!EMAIL_REGEX.test(normalized)) {
    throw new AppError("Invalid email format.", 400, "VALIDATION_ERROR", {
      field: "email",
    });
  }
  return normalized;
}

function validatePassword(password, { checkComplexity = true } = {}) {
  if (typeof password !== "string" || password.length === 0) {
    throw new AppError("Password is required.", 400, "VALIDATION_ERROR", {
      field: "password",
    });
  }
  if (checkComplexity) {
    if (password.length < 8 || password.length > 128) {
      throw new AppError(
        "Password must be between 8 and 128 characters.",
        400,
        "VALIDATION_ERROR",
        { field: "password" }
      );
    }
    const hasLetter = /[a-zA-Z]/.test(password);
    const hasDigit = /[0-9]/.test(password);
    if (!hasLetter || !hasDigit) {
      throw new AppError(
        "Password must contain at least one letter and one number.",
        400,
        "VALIDATION_ERROR",
        { field: "password" }
      );
    }
  }
  return password;
}

function validateOptionalPhone(phone) {
  if (phone === undefined || phone === null || phone === "") {
    return null;
  }
  const trimmed = assertNonEmptyString(phone, "phone", { min: 7, max: 20 });
  if (!PHONE_REGEX.test(trimmed)) {
    throw new AppError("Invalid phone number format.", 400, "VALIDATION_ERROR", {
      field: "phone",
    });
  }
  return trimmed;
}

function validateWalletAddress(walletAddress) {
  if (typeof walletAddress !== "string" || !ethers.isAddress(walletAddress.trim())) {
    throw new AppError("Invalid Ethereum wallet address.", 400, "VALIDATION_ERROR", {
      field: "walletAddress",
    });
  }
  return ethers.getAddress(walletAddress.trim());
}

function validateOptionalTxHash(txHash, fieldName = "txHash") {
  if (txHash === undefined || txHash === null || txHash === "") {
    return null;
  }
  if (typeof txHash !== "string" || !TX_HASH_REGEX.test(txHash.trim())) {
    throw new AppError(`Invalid ${fieldName} format.`, 400, "VALIDATION_ERROR", {
      field: fieldName,
    });
  }
  return txHash.trim().toLowerCase();
}

function validateUuid(id, fieldName = "id") {
  if (typeof id !== "string" || !UUID_REGEX.test(id.trim())) {
    throw new AppError(`Invalid ${fieldName} format.`, 400, "VALIDATION_ERROR", {
      field: fieldName,
    });
  }
  return id.trim();
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash: _removed, ...safeUser } = user;
  return safeUser;
}

module.exports = {
  assertNonEmptyString,
  validateEmail,
  validatePassword,
  validateOptionalPhone,
  validateWalletAddress,
  validateOptionalTxHash,
  validateUuid,
  sanitizeUser,
};
