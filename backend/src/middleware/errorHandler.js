const { config } = require("../config/env");
const AppError = require("../utils/AppError");

function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, "NOT_FOUND"));
}

function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || "INTERNAL_ERROR";
  let message = err.message || "An unexpected error occurred.";
  let details = err.details;

  // Handle malformed JSON request bodies
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "Malformed JSON in request body.";
  }

  // Handle Prisma unique constraint and record-not-found errors safely
  if (err && err.code === "P2002") {
    statusCode = 409;
    code = "CONFLICT";
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(", ") : "field";
    message = `A record with this ${target} already exists.`;
    details = { target: err.meta?.target };
  } else if (err && err.code === "P2025") {
    statusCode = 404;
    code = "NOT_FOUND";
    message = "Requested record was not found.";
  }

  const payload = {
    success: false,
    error: {
      code,
      message,
    },
  };

  if (details !== undefined) {
    payload.error.details = details;
  }

  if (config.nodeEnv === "development" && statusCode >= 500) {
    payload.error.stack = err.stack;
  }

  res.status(statusCode).json(payload);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
