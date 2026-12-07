import { useWallet } from "../../context/WalletContext";
import AlertBanner from "../common/AlertBanner";

export function shortenAddress(address) {
  if (!address) return "";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export default function WalletConnectCard({ expectedWalletAddress = null }) {
  const {
    metaMaskInstalled,
    account,
    chainId,
    expectedChainId,
    expectedChainName,
    isConnected,
    isCorrectChain,
    isConnecting,
    walletError,
    connectWallet,
    switchNetwork,
  } = useWallet();

  const walletMismatch =
    Boolean(expectedWalletAddress && account) &&
    expectedWalletAddress.toLowerCase() !== account.toLowerCase();

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 style={{ fontSize: "1rem" }}>MetaMask Blockchain Wallet</h3>
          <p style={{ fontSize: "0.84rem", color: "var(--color-text-secondary)" }}>
            Required for cryptographic signing on {expectedChainName} (Chain ID {expectedChainId}).
          </p>
        </div>
        {!metaMaskInstalled ? (
          <span className="badge badge-danger">Not Installed</span>
        ) : !isConnected ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={connectWallet}
            disabled={isConnecting}
          >
            {isConnecting ? "Connecting..." : "Connect MetaMask"}
          </button>
        ) : !isCorrectChain ? (
          <button
            type="button"
            className="btn btn-navy btn-sm"
            onClick={switchNetwork}
          >
            Switch to {expectedChainName}
          </button>
        ) : (
          <span className="badge badge-success">Connected</span>
        )}
      </div>

      {walletError && <AlertBanner variant="error" message={walletError} />}

      {!metaMaskInstalled ? (
        <p style={{ fontSize: "0.88rem", color: "var(--color-text-secondary)" }}>
          Install the MetaMask browser extension to sign and verify on-chain FIR transactions.
        </p>
      ) : (
        <div className="wallet-meta-grid">
          <div>
            <span className="wallet-meta-label">Connected Account</span>
            <div className="mono">{account || "Not connected"}</div>
          </div>
          <div>
            <span className="wallet-meta-label">Active Chain ID</span>
            <div className="mono">
              {chainId !== null ? `${chainId} ${isCorrectChain ? "(Valid)" : "(Mismatch)"}` : "—"}
            </div>
          </div>
          {expectedWalletAddress && (
            <div>
              <span className="wallet-meta-label">Registered Officer Wallet</span>
              <div className="mono">{expectedWalletAddress}</div>
            </div>
          )}
        </div>
      )}

      {walletMismatch && (
        <div style={{ marginTop: "0.75rem" }}>
          <AlertBanner
            variant="warning"
            message={`Connected MetaMask wallet (${shortenAddress(account)}) does not match your registered officer wallet (${shortenAddress(expectedWalletAddress)}).`}
          />
        </div>
      )}
    </div>
  );
}
