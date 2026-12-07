const rateLimit = require("express-rate-limit");
const { config } = require("../config/env");

function createRateLimitHandler(message) {
  return (_req, res, _next, options) => {
    res.status(options.statusCode || 429).json({
      success: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message,
      },
    });
  };
}

function createRateLimiters(overrides = {}) {
  const defaults = config.rateLimit;

  const loginLimiter = rateLimit({
    windowMs: overrides.loginWindowMs || defaults.loginWindowMs,
    limit: overrides.loginMax || defaults.loginMax,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false },
    handler: createRateLimitHandler(
      "Too many login attempts from this IP address. Please try again later."
    ),
  });

  const registerLimiter = rateLimit({
    windowMs: overrides.registerWindowMs || defaults.registerWindowMs,
    limit: overrides.registerMax || defaults.registerMax,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false },
    handler: createRateLimitHandler(
      "Too many registration requests from this IP address. Please try again later."
    ),
  });

  const apiLimiter = rateLimit({
    windowMs: overrides.apiWindowMs || defaults.apiWindowMs,
    limit: overrides.apiMax || defaults.apiMax,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false },
    handler: createRateLimitHandler(
      "Too many API requests from this IP address. Please slow down and try again shortly."
    ),
  });

  return {
    loginLimiter,
    registerLimiter,
    apiLimiter,
  };
}

module.exports = {
  createRateLimiters,
};
