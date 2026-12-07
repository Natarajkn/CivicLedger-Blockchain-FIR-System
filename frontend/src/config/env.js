export const env = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || "/api",
  contractAddress:
    import.meta.env.VITE_CONTRACT_ADDRESS ||
    "0x5FbDB2315678afecb367f032d93F642f64180aa3",
  chainId: Number(import.meta.env.VITE_CHAIN_ID || 31337),
  chainName: import.meta.env.VITE_CHAIN_NAME || "Hardhat Local",
  rpcUrl: import.meta.env.VITE_RPC_URL || "http://127.0.0.1:8545",
};

export const CHAIN_ID_HEX = `0x${env.chainId.toString(16)}`;
