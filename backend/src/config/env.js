const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

function getEnv(name, fallback) {
  const value = process.env[name];
  if (value !== undefined && value !== "") {
    return value;
  }
  if (fallback !== undefined) {
    return fallback;
  }
  return undefined;
}

function requireEnv(name) {
  const value = getEnv(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function parseTrustProxy(rawValue) {
  if (
    rawValue === undefined ||
    rawValue === null ||
    rawValue === "" ||
    rawValue === "false"
  ) {
    return false;
  }
  if (rawValue === "true") {
    throw new Error(
      "Invalid TRUST_PROXY='true': blind proxy trust is unsafe. Use a hop count (e.g., 1), 'loopback', or trusted CIDR."
    );
  }
  if (/^\d+$/.test(rawValue)) {
    return Number(rawValue);
  }
  return rawValue;
}

function parsePositiveInt(rawValue, fallback) {
  const parsed = Number(rawValue);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const config = {
  port: Number(getEnv("PORT", "5000")),
  nodeEnv: getEnv("NODE_ENV", "development"),
  corsOrigin: getEnv("CORS_ORIGIN", "http://localhost:3000"),
  trustProxy: parseTrustProxy(getEnv("TRUST_PROXY", "false")),
  rateLimit: {
    loginWindowMs: parsePositiveInt(getEnv("RATE_LIMIT_LOGIN_WINDOW_MS"), 15 * 60 * 1000),
    loginMax: parsePositiveInt(getEnv("RATE_LIMIT_LOGIN_MAX"), 5),
    registerWindowMs: parsePositiveInt(
      getEnv("RATE_LIMIT_REGISTER_WINDOW_MS"),
      60 * 60 * 1000
    ),
    registerMax: parsePositiveInt(getEnv("RATE_LIMIT_REGISTER_MAX"), 10),
    apiWindowMs: parsePositiveInt(getEnv("RATE_LIMIT_API_WINDOW_MS"), 15 * 60 * 1000),
    apiMax: parsePositiveInt(getEnv("RATE_LIMIT_API_MAX"), 120),
  },
  databaseUrl: getEnv("DATABASE_URL"),
  jwtSecret: getEnv("JWT_SECRET"),
  jwtExpiresIn: getEnv("JWT_EXPIRES_IN", "12h"),
  rpcUrl: getEnv("RPC_URL", "http://127.0.0.1:8545"),
  chainId: Number(getEnv("CHAIN_ID", "31337")),
  contractAddress: getEnv(
    "CONTRACT_ADDRESS",
    "0x5FbDB2315678afecb367f032d93F642f64180aa3"
  ),
  contractAbiPath: path.resolve(
    __dirname,
    "../..",
    getEnv(
      "CONTRACT_ABI_PATH",
      "../blockchain/artifacts/contracts/FIRManagement.sol/FIRManagement.json"
    )
  ),
};

function validateRequiredConfig() {
  requireEnv("DATABASE_URL");
  requireEnv("JWT_SECRET");
  requireEnv("CONTRACT_ADDRESS");
  requireEnv("RPC_URL");
}

module.exports = {
  config,
  validateRequiredConfig,
};
