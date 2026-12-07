const AppError = require("../utils/AppError");
const { verifyAccessToken } = require("../utils/jwt");
const { sanitizeUser } = require("../utils/validators");
const { findUserById } = require("../repositories/userRepository");

/**
 * Verifies Bearer JWT, loads current user state from PostgreSQL,
 * and attaches the sanitized user object to `req.user`.
 */
async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
      throw new AppError("Authentication required. Provide a Bearer token.", 401, "UNAUTHORIZED");
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError("Authentication token is missing.", 401, "UNAUTHORIZED");
    }

    const decoded = verifyAccessToken(token);
    if (!decoded || !decoded.sub) {
      throw new AppError("Invalid authentication token payload.", 401, "INVALID_TOKEN");
    }

    const user = await findUserById(decoded.sub);
    if (!user) {
      throw new AppError("Authenticated user no longer exists.", 401, "UNAUTHORIZED");
    }

    if (!user.isActive) {
      throw new AppError("User account is deactivated.", 403, "ACCOUNT_DISABLED");
    }

    req.user = sanitizeUser(user);
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Enforces role-based access control on authenticated routes.
 */
function authorizeRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError("Authentication required.", 401, "UNAUTHORIZED"));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          "You do not have permission to perform this action.",
          403,
          "FORBIDDEN"
        )
      );
    }

    return next();
  };
}

/**
 * Ensures the authenticated POLICE_OFFICER has an active, admin-authorized officer profile.
 */
function requireAuthorizedOfficer(req, _res, next) {
  if (!req.user) {
    return next(new AppError("Authentication required.", 401, "UNAUTHORIZED"));
  }

  if (req.user.role !== "POLICE_OFFICER") {
    return next(
      new AppError(
        "Only authorized police officers can perform this action.",
        403,
        "FORBIDDEN"
      )
    );
  }

  if (!req.user.officerProfile || !req.user.officerProfile.isChainAuthorized) {
    return next(
      new AppError(
        "Police officer account is not authorized or has been revoked.",
        403,
        "OFFICER_NOT_AUTHORIZED"
      )
    );
  }

  return next();
}

module.exports = {
  authenticate,
  authorizeRoles,
  requireAuthorizedOfficer,
};
