const fs = require("fs");
const { ethers } = require("ethers");
const { config } = require("./env");

let cachedAbi = null;

/**
 * Loads the compiled FIRManagement ABI from the Hardhat artifact without modifying blockchain files.
 */
function loadContractAbi() {
  if (cachedAbi) {
    return cachedAbi;
  }

  if (!fs.existsSync(config.contractAbiPath)) {
    throw new Error(
      `FIRManagement artifact not found at ${config.contractAbiPath}. Compile the blockchain module first.`
    );
  }

  const artifact = JSON.parse(fs.readFileSync(config.contractAbiPath, "utf8"));
  if (!Array.isArray(artifact.abi)) {
    throw new Error("Invalid FIRManagement artifact: missing ABI array.");
  }

  cachedAbi = artifact.abi;
  return cachedAbi;
}

/**
 * Creates a read-only JSON-RPC provider and contract instance.
 * Write transactions are signed externally by authorized officers via MetaMask.
 */
function getReadOnlyBlockchain() {
  const provider = new ethers.JsonRpcProvider(config.rpcUrl, config.chainId, {
    staticNetwork: true,
    cacheTimeout: -1,
  });
  const abi = loadContractAbi();
  const contract = new ethers.Contract(config.contractAddress, abi, provider);

  return {
    provider,
    contract,
    abi,
    contractAddress: config.contractAddress,
    chainId: config.chainId,
  };
}

module.exports = {
  loadContractAbi,
  getReadOnlyBlockchain,
};
