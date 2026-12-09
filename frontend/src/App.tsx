import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserProvider, getAddress, isAddress } from "ethers";
import type { Eip1193Provider } from "ethers";
import { loadDeployment, LOCAL_CHAIN_ID, readMarketplace, sendMarketplaceTransaction } from "./marketplace";
import type { DeploymentConfig, MarketplaceAction, MarketplaceSnapshot } from "./marketplace";
import WalletInfo from "./components/WalletInfo";
import OrderDetails from "./components/OrderDetails";
import OrderActions from "./components/OrderActions";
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

// viena busena sieja paskyra su jai nuskaitytais sutarties duomenimis
interface ConnectionState {
  account: string | null;
  chainId: number | null;
  snapshot: MarketplaceSnapshot | null;
  walletError: string | null;
  readError: string | null;
  isLoading: boolean;
}

interface TransactionState {
  phase: "approval" | "pending" | "success" | "error";
  message: string;
}

function transactionError(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === 4001 || error.code === "ACTION_REJECTED") return "Transaction rejected in MetaMask.";
    if (error.code === "CALL_EXCEPTION") {
      const reason = "reason" in error && typeof error.reason === "string" ? error.reason : null;
      return reason ? `Contract rejected transaction: ${reason}` : "Contract rejected transaction.";
    }
  }
  return error instanceof Error ? error.message : "Transaction failed. Check MetaMask and the local node.";
}

const INITIAL_CONNECTION_STATE: ConnectionState = {
  account: null,
  chainId: null,
  snapshot: null,
  walletError: null,
  readError: null,
  isLoading: true,
};

export default function App() {
  // useState saugo konfiguracijos ir prisijungimo duomenis tarp renderinimu
  const [deployment, setDeployment] = useState<DeploymentState>({ status: "loading" });
  const [connection, setConnection] = useState<ConnectionState>(INITIAL_CONNECTION_STATE);
  const [transaction, setTransaction] = useState<TransactionState | null>(null);
  // requestId neleidzia senam skaitymui pakeisti naujesniu duomenu
  const requestId = useRef(0);
  // transactionId atmeta rezultatus po paskyros ar tinklo keitimo
  const transactionId = useRef(0);
  // transactionPending uzrakina pakartotini veiksma iki operacijos pabaigos
  const transactionPending = useRef(false);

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
    // vienas atnaujinimas nuskaito pinigine ir sutarties duomenis
    const currentRequest = ++requestId.current;
    setConnection(INITIAL_CONNECTION_STATE);

    const ethereum = window.ethereum;
    if (!ethereum?.isMetaMask) {
      setConnection({ ...INITIAL_CONNECTION_STATE, walletError: "Install MetaMask to connect a wallet.", isLoading: false });
      return;
    }

    let account: string | null = null;
    let chainId: number | null = null;
    let snapshot: MarketplaceSnapshot | null = null;
    let readingContract = false;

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
        if (deployment.status === "ready") {
          readingContract = true;
          if (await provider.getCode(deployment.config.address) === "0x") {
            throw new Error("No contract found at the deployment address. Redeploy and reload.");
          }
          if (account) {
            snapshot = await readMarketplace(deployment.config, provider, account);
          }
        }

        // requestId neleidzia senam atsakymui pakeisti naujesnes busenos
        if (currentRequest === requestId.current) {
          setConnection({ ...INITIAL_CONNECTION_STATE, account, chainId, snapshot, isLoading: false });
        }
      } finally {
        // destroy atlaisvina BrowserProvider naudojamus resursus
        provider.destroy();
      }
    } catch (error) {
      if (currentRequest === requestId.current) {
        const isRejected = typeof error === "object" && error !== null && "code" in error && (error.code === 4001 || error.code === "ACTION_REJECTED");
        const message = isRejected ? "Wallet connection was rejected." : error instanceof Error ? error.message : "Could not connect to MetaMask.";
        setConnection({
          ...INITIAL_CONNECTION_STATE,
          account,
          chainId,
          walletError: readingContract ? null : message,
          readError: readingContract ? message : null,
          isLoading: false,
        });
      }
    }
  }, [deployment]);

  // vienas handleris valdo visu sesiu sutarties veiksmu eiga
  async function executeTransaction(action: MarketplaceAction, courier?: string) {
    if (transactionPending.current || deployment.status !== "ready" || !connection.account ||
        connection.chainId !== LOCAL_CHAIN_ID || !connection.snapshot || !window.ethereum?.isMetaMask) return;

    const account = connection.account;
    const snapshot = connection.snapshot;
    const ethereum = window.ethereum;
    const currentTransaction = ++transactionId.current;
    transactionPending.current = true;
    // faze atskiria pinigines patvirtinima nuo bloko patvirtinimo
    setTransaction({ phase: "approval", message: "Waiting for MetaMask confirmation..." });

    try {
      const accounts: unknown = await ethereum.request({ method: "eth_accounts" });
      if (!Array.isArray(accounts) || typeof accounts[0] !== "string" ||
          !isAddress(accounts[0]) || getAddress(accounts[0]) !== account) {
        throw new Error("Active MetaMask account changed. Refresh and try again.");
      }

      const provider = new BrowserProvider(ethereum);
      try {
        if (Number((await provider.getNetwork()).chainId) !== LOCAL_CHAIN_ID) {
          throw new Error("Switch MetaMask to the local Hardhat network (chain ID 31337).");
        }
        if (await provider.getCode(deployment.config.address) === "0x") {
          throw new Error("No contract found at the deployment address. Redeploy and reload.");
        }

        // signer leidzia siusti transakcijas pasirinktos paskyros vardu
        const signer = await provider.getSigner(account);
        if (currentTransaction !== transactionId.current) {
          throw new Error("Active MetaMask account changed. Refresh and try again.");
        }
        const tx = await sendMarketplaceTransaction(deployment.config, signer, action, snapshot.price, courier);

        if (currentTransaction === transactionId.current) {
          setTransaction({ phase: "pending", message: "Pending transaction confirmation..." });
        }
        // tx.wait laukia bloko patvirtinimo pries rodant sekme
        const receipt = await tx.wait();
        if (!receipt || receipt.status !== 1) throw new Error("Transaction was not confirmed successfully.");
      } finally {
        provider.destroy();
      }

      if (currentTransaction === transactionId.current) {
        setTransaction({ phase: "success", message: "Transaction confirmed." });
      }
      await refreshWallet(false);
    } catch (error) {
      if (currentTransaction === transactionId.current) {
        setTransaction({ phase: "error", message: transactionError(error) });
      }
    } finally {
      transactionPending.current = false;
      if (currentTransaction !== transactionId.current) setTransaction(null);
    }
  }

  // atnaujiname pinigines busena ir registruojame ivykiu klausytojus
  useEffect(() => {
    if (deployment.status === "loading") return;

    const ethereum = window.ethereum;
    if (!ethereum?.isMetaMask) {
      void refreshWallet(false);
      return;
    }

    // pasikeitus paskyrai ar tinklui atnaujiname pinigines busena
    const onWalletChange = () => {
      ++transactionId.current;
      // ankstesnes paskyros rezultatas dingsta o vykdoma operacija lieka uzrakinta
      setTransaction(transactionPending.current
        ? { phase: "pending", message: "A previous wallet operation is still in progress..." }
        : null);
      void refreshWallet(false);
    };
    ethereum.on("accountsChanged", onWalletChange);
    ethereum.on("chainChanged", onWalletChange);
    void refreshWallet(false);

    return () => {
      // ignoruojame senus atsakymus ir pasaliname ivykiu klausytojus
      ++requestId.current;
      ++transactionId.current;
      ethereum.removeListener("accountsChanged", onWalletChange);
      ethereum.removeListener("chainChanged", onWalletChange);
    };
  }, [deployment, refreshWallet]);

  // prisijungimo statusa nustatome pagal jau turima busena
  let connectionStatus = "Wallet disconnected";
  if (connection.isLoading) connectionStatus = "Checking wallet";
  else if (!window.ethereum?.isMetaMask) connectionStatus = "MetaMask unavailable";
  else if (deployment.status === "error") connectionStatus = "Deployment unavailable";
  else if (connection.walletError) connectionStatus = "Connection unavailable";
  else if (connection.readError) connectionStatus = "Contract unavailable";
  else if (connection.account) connectionStatus = "Connected";

  const isPending = transaction?.phase === "approval" || transaction?.phase === "pending";

  return (
    <main className="marketplace-app">
      <h1>Decentralized Marketplace</h1>
      <WalletInfo
        status={connectionStatus}
        account={connection.account}
        chainId={connection.chainId}
        contractAddress={deployment.status === "ready" ? deployment.config.address : null}
        canConnect={!connection.isLoading && !isPending && deployment.status !== "loading" && Boolean(window.ethereum?.isMetaMask)}
        onConnect={() => void refreshWallet(true)}
      />
      {deployment.status === "error" && <p role="alert">{deployment.message}</p>}
      {connection.walletError && <p role="alert">{connection.walletError}</p>}
      {connection.readError && <p role="alert">{connection.readError}</p>}
      {connection.account && !connection.walletError && deployment.status === "ready" && (
        <>
          <button type="button" onClick={() => void refreshWallet(false)} disabled={connection.isLoading || isPending}>
            Refresh
          </button>
          {connection.snapshot && <OrderDetails account={connection.account} snapshot={connection.snapshot} />}
          {connection.snapshot && (
            <OrderActions
              account={connection.account}
              snapshot={connection.snapshot}
              isPending={isPending}
              onAction={(action, courier) => { void executeTransaction(action, courier); }}
            />
          )}
          {transaction && <p role={transaction.phase === "error" ? "alert" : "status"}>{transaction.message}</p>}
        </>
      )}
    </main>
  );
}
