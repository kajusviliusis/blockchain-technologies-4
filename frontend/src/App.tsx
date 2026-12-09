import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserProvider, getAddress, isAddress } from "ethers";
import type { Eip1193Provider } from "ethers";
import { loadDeployment, LOCAL_CHAIN_ID } from "./marketplace";
import type { DeploymentConfig } from "./marketplace";
import "./App.styles.scss";

// papildome Eip1193Provider tipa ivykiu klausymo metodais
interface MetaMaskProvider extends Eip1193Provider {
  isMetaMask?: boolean;
  on(event: "accountsChanged" | "chainChanged", listener: () => void): void;
  removeListener(event: "accountsChanged" | "chainChanged", listener: () => void): void;
}

// papildome globalu Window tipa ethereum lauku
declare global {
  interface Window {
    ethereum?: MetaMaskProvider;
  }
}

// union tipas apibrezia tris galimas konfiguracijos busenas
type DeploymentState =
  | { status: "loading" }
  | { status: "ready"; config: DeploymentConfig }
  | { status: "error"; message: string };

// pinigines busena saugo paskyra tinkla klaida ir ikrovima
interface WalletState {
  account: string | null;
  chainId: number | null;
  error: string | null;
  isLoading: boolean;
}

export default function App() {
  // useState saugo konfiguracijos ir pinigines busenas tarp renderinimu
  const [deployment, setDeployment] = useState<DeploymentState>({ status: "loading" });
  const [wallet, setWallet] = useState<WalletState>({
    account: null,
    chainId: null,
    error: null,
    isLoading: true,
  });
  // useRef saugo reiksme tarp renderinimu nesukeldamas naujo renderinimo
  const requestId = useRef(0);

  // uzkrauname konfiguracija komponentui uzsikrovus
  useEffect(() => {
    let active = true;

    // async funkcija visada grazina Promise
    async function loadConfiguration() {
      try {
        const config = await loadDeployment();
        if (active) setDeployment({ status: "ready", config });
      } catch (error) {
        if (active) {
          setDeployment({
            status: "error",
            message: error instanceof Error ? error.message : "Could not load deployment configuration.",
          });
        }
      }
    }

    // paleidziame asinchronine funkcija nelaukdami jos rezultato
    void loadConfiguration();
    // cleanup neleidzia velai gautam atsakymui atnaujinti pasalinto komponento
    return () => { active = false; };
  }, []);

  // useCallback islaiko ta pacia funkcijos nuoroda kol deployment nesikeicia
  const refreshWallet = useCallback(async (requestAccess: boolean) => {
    // requestId atskiria vienu metu vykdomas pinigines uzklausas
    const currentRequest = ++requestId.current;
    setWallet({ account: null, chainId: null, error: null, isLoading: true });

    const ethereum = window.ethereum;
    if (!ethereum?.isMetaMask) {
      setWallet({ account: null, chainId: null, error: "Install MetaMask to connect a wallet.", isLoading: false });
      return;
    }

    let account: string | null = null;
    let chainId: number | null = null;

    try {
      // eth_accounts gauna paskyras o eth_requestAccounts praso prieigos
      const accounts: unknown = await ethereum.request({ method: requestAccess ? "eth_requestAccounts" : "eth_accounts" });
      // patikriname gautu paskyru duomenis
      if (!Array.isArray(accounts)) {
        throw new Error("MetaMask returned invalid accounts.");
      }
      if (accounts.length > 0) {
        const selectedAccount: unknown = accounts[0];
        // isAddress tikrina adresa o getAddress suteikia jam checksum formata
        if (typeof selectedAccount !== "string" || !isAddress(selectedAccount)) {
          throw new Error("MetaMask returned an invalid account.");
        }
        account = getAddress(selectedAccount);
      }

      // leidzia komunikuoti su Ethereum tinklu per MetaMask
      const provider = new BrowserProvider(ethereum);
      try {
        chainId = Number((await provider.getNetwork()).chainId);
        if (chainId !== LOCAL_CHAIN_ID) {
          throw new Error("Switch MetaMask to the local Hardhat network (chain ID 31337).");
        }
        if (deployment.status === "ready" && await provider.getCode(deployment.config.address) === "0x") {
          throw new Error("No contract found at the deployment address. Redeploy and reload.");
        }
      } finally {
        // destroy atlaisvina BrowserProvider naudojamus resursus
        provider.destroy();
      }

      // busena atnaujina tik naujausios uzklausos atsakymas
      if (currentRequest === requestId.current) {
        setWallet({ account, chainId, error: null, isLoading: false });
      }
    } catch (error) {
      if (currentRequest === requestId.current) {
        const isRejected = typeof error === "object" && error !== null && "code" in error && (error.code === 4001 || error.code === "ACTION_REJECTED");
        setWallet({
          account,
          chainId,
          error: isRejected ? "Wallet connection was rejected." : error instanceof Error ? error.message : "Could not connect to MetaMask.",
          isLoading: false,
        });
      }
    }
  }, [deployment]);

  // atnaujiname pinigines busena ir registruojame ivykiu klausytojus
  useEffect(() => {
    if (deployment.status === "loading") return;

    const ethereum = window.ethereum;
    if (!ethereum?.isMetaMask) {
      void refreshWallet(false);
      return;
    }

    // pasikeitus paskyrai ar tinklui atnaujiname pinigines busena
    const onWalletChange = () => { void refreshWallet(false); };
    ethereum.on("accountsChanged", onWalletChange);
    ethereum.on("chainChanged", onWalletChange);
    void refreshWallet(false);

    return () => {
      // ignoruojame senus atsakymus ir pasaliname ivykiu klausytojus
      ++requestId.current;
      ethereum.removeListener("accountsChanged", onWalletChange);
      ethereum.removeListener("chainChanged", onWalletChange);
    };
  }, [deployment, refreshWallet]);

  // prisijungimo statusa nustatome pagal jau turima busena
  let connectionStatus = "Wallet disconnected";
  if (wallet.isLoading) connectionStatus = "Checking wallet";
  else if (!window.ethereum?.isMetaMask) connectionStatus = "MetaMask unavailable";
  else if (deployment.status === "error") connectionStatus = "Deployment unavailable";
  else if (wallet.error) connectionStatus = "Connection unavailable";
  else if (wallet.account) connectionStatus = "Connected";

  return (
    <main className="marketplace-app">
      <h1>Decentralized Marketplace</h1>
      <section aria-label="Wallet connection">
        <p>Status: {connectionStatus}</p>
        <p>Account: {wallet.account ?? "Not connected"}</p>
        <p>Network: {wallet.chainId === null ? "Unknown" : `Chain ${wallet.chainId}`}</p>
        <p>Contract: {deployment.status === "ready" ? deployment.config.address : "Unavailable"}</p>
        <button type="button" onClick={() => void refreshWallet(true)} disabled={wallet.isLoading || deployment.status === "loading" || !window.ethereum?.isMetaMask}>
          Connect Wallet
        </button>
        {deployment.status === "error" && <p role="alert">{deployment.message}</p>}
        {wallet.error && <p role="alert">{wallet.error}</p>}
      </section>
    </main>
  );
}
