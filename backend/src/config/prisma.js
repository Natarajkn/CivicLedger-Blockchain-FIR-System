const { PrismaClient } = require("@prisma/client");
const { config } = require("./env");

const globalForPrisma = globalThis;

const prisma =
  globalForPrisma.__firPrismaClient ||
  new PrismaClient({
    log:
      config.nodeEnv === "development"
        ? ["warn", "error"]
        : ["error"],
  });

if (config.nodeEnv !== "production") {
  globalForPrisma.__firPrismaClient = prisma;
}

async function connectDatabase() {
  await prisma.$connect();
  await prisma.$queryRaw`SELECT 1`;
}

async function disconnectDatabase() {
  await prisma.$disconnect();
}

module.exports = {
  prisma,
  connectDatabase,
  disconnectDatabase,
};
