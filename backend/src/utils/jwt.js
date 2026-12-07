const jwt = require("jsonwebtoken");
const { config } = require("../config/env");
const AppError = require("./AppError");

function signAccessToken(user) {
  if (!config.jwtSecret) {
    throw new AppError("JWT secret is not configured.", 500, "CONFIG_ERROR");
  }

  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
  };

  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
    issuer: "fir-management-api",
  });
}

function verifyAccessToken(token) {
  if (!config.jwtSecret) {
    throw new AppError("JWT secret is not configured.", 500, "CONFIG_ERROR");
  }

  try {
    return jwt.verify(token, config.jwtSecret, {
      issuer: "fir-management-api",
    });
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw new AppError("Authentication token has expired.", 401, "TOKEN_EXPIRED");
    }
    throw new AppError("Invalid authentication token.", 401, "INVALID_TOKEN");
  }
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
};
