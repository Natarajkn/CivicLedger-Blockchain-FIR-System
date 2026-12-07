const http = require("http");
const app = require("./app");
const { config, validateRequiredConfig } = require("./config/env");
const { connectDatabase, disconnectDatabase } = require("./config/prisma");

let server;

async function startServer() {
  validateRequiredConfig();

  if (!Number.isInteger(config.port) || config.port <= 0) {
    throw new Error(`Invalid PORT value: ${config.port}`);
  }

  await connectDatabase();
  console.log("PostgreSQL database connected successfully.");

  server = http.createServer(app);
  server.listen(config.port, () => {
    console.log(
      `FIR Management backend server listening on http://localhost:${config.port} (${config.nodeEnv})`
    );
  });
}

async function shutdown(signal) {
  console.log(`\nReceived ${signal}. Shutting down server gracefully...`);
  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDatabase();
    console.log("PostgreSQL connection closed. Shutdown complete.");
    process.exit(0);
  } catch (error) {
    console.error("Error during graceful shutdown:", error);
    process.exit(1);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer().catch(async (error) => {
  console.error("Failed to start backend server:", error.message);
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
