const express = require("express");
const request = require("supertest");
const { createRateLimiters } = require("../src/middleware/rateLimiter");
const healthRoutes = require("../src/routes/healthRoutes");

describe("API Rate Limiting", () => {
  let app;

  beforeEach(() => {
    const limiters = createRateLimiters({
      loginMax: 2,
      registerMax: 2,
      apiMax: 2,
      loginWindowMs: 60000,
      registerWindowMs: 60000,
      apiWindowMs: 60000,
    });

    app = express();
    app.set("trust proxy", false);

    app.use("/api/health", healthRoutes);
    app.post("/api/auth/login", limiters.loginLimiter, (_req, res) => {
      res.status(200).json({ success: true });
    });
    app.post("/api/auth/register", limiters.registerLimiter, (_req, res) => {
      res.status(201).json({ success: true });
    });
    app.get("/api/data", limiters.apiLimiter, (_req, res) => {
      res.status(200).json({ success: true });
    });
  });

  test("allows login requests within the limit and blocks excess requests", async () => {
    await request(app).post("/api/auth/login").expect(200);
    await request(app).post("/api/auth/login").expect(200);

    const response = await request(app).post("/api/auth/login").expect(429);

    expect(response.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
  });

  test("allows registration requests within the limit and blocks excess requests", async () => {
    await request(app).post("/api/auth/register").expect(201);
    await request(app).post("/api/auth/register").expect(201);

    const response = await request(app).post("/api/auth/register").expect(429);

    expect(response.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
  });

  test("blocks excess general API requests", async () => {
    await request(app).get("/api/data").expect(200);
    await request(app).get("/api/data").expect(200);

    const response = await request(app).get("/api/data").expect(429);

    expect(response.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
  });

  test("does not rate limit health checks", async () => {
    for (let i = 0; i < 5; i++) {
      await request(app).get("/api/health").expect(200);
    }
  });
});
