const express = require("express");
const { register, login, me } = require("../controllers/authController");
const { authenticate } = require("../middleware/authMiddleware");
const { createRateLimiters } = require("../middleware/rateLimiter");

function createAuthRouter(limiters = createRateLimiters()) {
  const router = express.Router();

  router.post("/register", limiters.registerLimiter, register);
  router.post("/login", limiters.loginLimiter, login);
  router.get("/me", limiters.apiLimiter, authenticate, me);

  return router;
}

const defaultRouter = createAuthRouter();
defaultRouter.createAuthRouter = createAuthRouter;

module.exports = defaultRouter;
