import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import { env } from "../config/env";
import {
  getConnectedWalletState,
  hasMetaMask,
  requestMetaMaskConnection,
  switchToConfiguredNetwork,
} from "../services/blockchainService";

const WalletContext = createContext(null);

export function WalletProvider({ children }) {
  const [account, setAccount] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [walletError, setWalletError] = useState(null);
  const metaMaskInstalled = hasMetaMask();

  const syncWalletState = useCallback(async () => {
    if (!hasMetaMask()) {
      setAccount(null);
      setChainId(null);
      return;
    }

    try {
      const state = await getConnectedWalletState();
      setAccount(state.account);
      setChainId(state.chainId);
    } catch (error) {
      setWalletError(error?.message || "Unable to read MetaMask state.");
    }
  }, []);

  useEffect(() => {
    syncWalletState();

    const ethereum = typeof window !== "undefined" ? window.ethereum : undefined;
    if (!ethereum || typeof ethereum.on !== "function") {
      return undefined;
    }

    const handleAccountsChanged = (accounts) => {
      if (!accounts || accounts.length === 0) {
        setAccount(null);
      } else {
        try {
          setAccount(ethers.getAddress(accounts[0]));
        } catch {
          setAccount(accounts[0]);
        }
      }
      setWalletError(null);
    };

    const handleChainChanged = (chainHex) => {
      setChainId(chainHex ? parseInt(chainHex, 16) : null);
      setWalletError(null);
    };

    ethereum.on("accountsChanged", handleAccountsChanged);
    ethereum.on("chainChanged", handleChainChanged);

    return () => {
      ethereum.removeListener?.("accountsChanged", handleAccountsChanged);
      ethereum.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [syncWalletState]);

  const connectWallet = useCallback(async () => {
    setIsConnecting(true);
    setWalletError(null);
    try {
      const state = await requestMetaMaskConnection();
      setAccount(state.account);
      setChainId(state.chainId);
      return state;
    } catch (error) {
      const message = error?.message || "Failed to connect MetaMask.";
      setWalletError(message);
      throw error;
    } finally {
      setIsConnecting(false);
    }
  }, []);

  const switchNetwork = useCallback(async () => {
    setWalletError(null);
    try {
      await switchToConfiguredNetwork();
      await syncWalletState();
    } catch (error) {
      const message = error?.message || "Failed to switch MetaMask network.";
      setWalletError(message);
      throw error;
    }
  }, [syncWalletState]);

  const disconnectWallet = useCallback(() => {
    setAccount(null);
    setWalletError(null);
  }, []);

  const isCorrectChain = chainId === env.chainId;

  const value = useMemo(
    () => ({
      metaMaskInstalled,
      account,
      chainId,
      expectedChainId: env.chainId,
      expectedChainName: env.chainName,
      isConnected: Boolean(account),
      isCorrectChain,
      isConnecting,
      walletError,
      connectWallet,
      switchNetwork,
      disconnectWallet,
      syncWalletState,
    }),
    [
      metaMaskInstalled,
      account,
      chainId,
      isCorrectChain,
      isConnecting,
      walletError,
      connectWallet,
      switchNetwork,
      disconnectWallet,
      syncWalletState,
    ]
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error("useWallet must be used within a WalletProvider.");
  }
  return ctx;
}
