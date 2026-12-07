const express = require("express");
const healthRoutes = require("./healthRoutes");
const authRoutes = require("./authRoutes");
const adminRoutes = require("./adminRoutes");
const complaintRoutes = require("./complaintRoutes");
const firRoutes = require("./firRoutes");
const { createRateLimiters } = require("../middleware/rateLimiter");

function createApiRouter(rateLimitOverrides = {}) {
  const router = express.Router();
  const limiters = createRateLimiters(rateLimitOverrides);

  // Health checks must never be blocked by API rate limiting
  router.use("/health", healthRoutes);

  router.use("/auth", authRoutes.createAuthRouter(limiters));
  router.use("/admin", limiters.apiLimiter, adminRoutes);
  router.use("/complaints", limiters.apiLimiter, complaintRoutes);
  router.use("/firs", limiters.apiLimiter, firRoutes);

  return router;
}

const defaultRouter = createApiRouter();
defaultRouter.createApiRouter = createApiRouter;

module.exports = defaultRouter;
