const request = require("supertest");
const app = require("../src/app");
const { prisma, disconnectDatabase } = require("../src/config/prisma");

describe("GET /api/health", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it("returns 200 OK with server and PostgreSQL connected status", async () => {
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.server).toEqual(
      expect.objectContaining({
        status: "up",
        environment: expect.any(String),
        uptimeSeconds: expect.any(Number),
        timestamp: expect.any(String),
      })
    );
    expect(res.body.database).toEqual({
      status: "connected",
      provider: "postgresql",
    });
  });

  it("returns 503 Service Unavailable when PostgreSQL query fails", async () => {
    jest
      .spyOn(prisma, "$queryRaw")
      .mockRejectedValueOnce(new Error("Connection refused"));

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(503);
    expect(res.body.status).toBe("degraded");
    expect(res.body.database).toEqual({
      status: "disconnected",
      provider: "postgresql",
      message: "Unable to reach PostgreSQL database.",
    });
  });

  it("returns 404 JSON payload for unknown routes", async () => {
    const res = await request(app).get("/api/nonexistent");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "Route not found: GET /api/nonexistent",
      },
    });
  });
});
