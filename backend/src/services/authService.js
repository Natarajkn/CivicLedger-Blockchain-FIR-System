const AppError = require("../utils/AppError");
const { hashPassword, verifyPassword } = require("../utils/password");
const { signAccessToken } = require("../utils/jwt");
const {
  assertNonEmptyString,
  validateEmail,
  validatePassword,
  validateOptionalPhone,
  sanitizeUser,
} = require("../utils/validators");
const {
  findUserByEmail,
  findUserById,
  createCitizenUser,
} = require("../repositories/userRepository");

async function registerCitizen(payload) {
  if (!payload || typeof payload !== "object") {
    throw new AppError("Request body is required.", 400, "VALIDATION_ERROR");
  }

  if (payload.role !== undefined && payload.role !== "CITIZEN") {
    throw new AppError(
      "Public registration only supports CITIZEN accounts.",
      403,
      "ROLE_ASSIGNMENT_FORBIDDEN"
    );
  }

  const email = validateEmail(payload.email);
  const password = validatePassword(payload.password, { checkComplexity: true });
  const fullName = assertNonEmptyString(payload.fullName, "fullName", {
    min: 2,
    max: 120,
  });
  const phone = validateOptionalPhone(payload.phone);

  const existing = await findUserByEmail(email);
  if (existing) {
    throw new AppError("An account with this email already exists.", 409, "EMAIL_IN_USE");
  }

  const passwordHash = await hashPassword(password);
  const user = await createCitizenUser({
    email,
    passwordHash,
    fullName,
    phone,
  });

  const token = signAccessToken(user);

  return {
    user: sanitizeUser(user),
    token,
  };
}

async function loginUser(payload) {
  if (!payload || typeof payload !== "object") {
    throw new AppError("Request body is required.", 400, "VALIDATION_ERROR");
  }

  const email = validateEmail(payload.email);
  const password = validatePassword(payload.password, { checkComplexity: false });

  const user = await findUserByEmail(email);
  if (!user) {
    throw new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
  }

  const isPasswordValid = await verifyPassword(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
  }

  if (!user.isActive) {
    throw new AppError("User account is deactivated.", 403, "ACCOUNT_DISABLED");
  }

  const token = signAccessToken(user);

  return {
    user: sanitizeUser(user),
    token,
  };
}

async function getCurrentUserProfile(userId) {
  const user = await findUserById(userId);
  if (!user) {
    throw new AppError("User not found.", 404, "USER_NOT_FOUND");
  }
  return sanitizeUser(user);
}

module.exports = {
  registerCitizen,
  loginUser,
  getCurrentUserProfile,
};
