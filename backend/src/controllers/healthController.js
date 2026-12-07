const { prisma } = require("../config/prisma");
const { config } = require("../config/env");

/**
 * Verifies Express server responsiveness and live PostgreSQL connectivity via Prisma.
 */
async function getHealth(_req, res, next) {
  const timestamp = new Date().toISOString();
  const uptimeSeconds = Math.floor(process.uptime());

  try {
    await prisma.$queryRaw`SELECT 1`;

    return res.status(200).json({
      status: "ok",
      server: {
        status: "up",
        environment: config.nodeEnv,
        uptimeSeconds,
        timestamp,
      },
      database: {
        status: "connected",
        provider: "postgresql",
      },
    });
  } catch (error) {
    if (error && typeof error.message === "string") {
      return res.status(503).json({
        status: "degraded",
        server: {
          status: "up",
          environment: config.nodeEnv,
          uptimeSeconds,
          timestamp,
        },
        database: {
          status: "disconnected",
          provider: "postgresql",
          message: "Unable to reach PostgreSQL database.",
        },
      });
    }
    return next(error);
  }
}

module.exports = {
  getHealth,
};
