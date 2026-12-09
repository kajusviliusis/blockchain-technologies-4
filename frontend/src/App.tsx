import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserProvider, getAddress, isAddress } from "ethers";
import type { Eip1193Provider } from "ethers";
import { loadDeployment, LOCAL_CHAIN_ID, readMarketplace, sendMarketplaceTransaction } from "./marketplace";
import type { DeploymentConfig, MarketplaceAction, MarketplaceSnapshot } from "./marketplace";
import WalletInfo from "./components/WalletInfo";
import type { ConnectionStatus } from "./components/WalletInfo";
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

const revertMessages: Record<string, string> = {
  "Only seller": "Šį veiksmą gali atlikti tik pardavėjas.",
  "Only buyer": "Šį veiksmą gali atlikti tik pirkėjas.",
  "Only courier": "Šį veiksmą gali atlikti tik kurjeris.",
  "Invalid order status": "Šis veiksmas neleidžiamas dabartinėje užsakymo būsenoje.",
  "Seller cannot purchase": "Pardavėjas negali pirkti savo prekės.",
  "Incorrect payment amount": "Mokėjimo suma turi tiksliai atitikti prekės kainą.",
  "Courier cannot be zero address": "Kurjerio adresas negali būti nulinis.",
  "Courier must be distinct": "Kurjerio adresas turi skirtis nuo pardavėjo ir pirkėjo adresų.",
  "No funds to withdraw": "Nėra lėšų, kurias galima atsiimti.",
  "Transfer failed": "Nepavyko pervesti lėšų.",
};

const userErrorMessages = new Set([
  "Netinkami diegimo duomenys. Dar kartą vykdykite npm run deploy.",
  "Nerasti diegimo duomenys. Vykdykite npm run deploy.",
  "„MetaMask“ grąžino netinkamą paskyrų sąrašą.",
  "„MetaMask“ grąžino netinkamą paskyros adresą.",
  "Pasirinkite vietinį „Hardhat“ tinklą (grandinės ID 31337).",
  "Nurodytu adresu sutartis nerasta. Įdiekite ją iš naujo ir atnaujinkite duomenis.",
  "Nepavyko nuskaityti prekyvietės duomenų.",
  "Netinkami užsakymo duomenys.",
  "Pasikeitė aktyvi paskyra. Atnaujinkite duomenis ir bandykite dar kartą.",
  "Įveskite kurjerio adresą.",
  "Transakcija nebuvo sėkmingai patvirtinta.",
]);

function transactionError(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === 4001 || error.code === "ACTION_REJECTED") return "Transakcija atmesta piniginėje „MetaMask“.";
    if (error.code === "CALL_EXCEPTION") {
      const reason = "reason" in error && typeof error.reason === "string" ? error.reason : null;
      if (reason && revertMessages[reason]) return revertMessages[reason];
      console.error("Unknown contract revert", error);
      return "Sutartis atmetė transakciją.";
    }
  }
  if (error instanceof Error && userErrorMessages.has(error.message)) return error.message;
  console.error("Marketplace transaction failed", error);
  return "Transakcija nepavyko. Patikrinkite piniginę ir vietinį tinklą.";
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
  // ref saugo naujausia konfiguracija ivykiu klausytojams
  const deploymentRef = useRef<DeploymentState>({ status: "loading" });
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
        if (active) {
          deploymentRef.current = { status: "ready", config };
          setDeployment(deploymentRef.current);
        }
      } catch (error) {
        if (active) {
          if (!(error instanceof Error && userErrorMessages.has(error.message))) console.error("Deployment loading failed", error);
          deploymentRef.current = {
            status: "error",
            message: error instanceof Error && userErrorMessages.has(error.message) ? error.message : "Nepavyko įkelti diegimo duomenų.",
          };
          setDeployment(deploymentRef.current);
        }
      }
    }

    // paleidziame asinchronine funkcija nelaukdami jos rezultato
    void loadConfiguration();
    // cleanup neleidzia velai gautam atsakymui atnaujinti pasalinto komponento
    return () => { active = false; };
  }, []);

  // useCallback islaiko ta pacia funkcijos nuoroda ivykiu klausytojams
  const refreshWallet = useCallback(async (requestAccess: boolean, reloadDeployment = false) => {
    // vienas atnaujinimas nuskaito pinigine ir sutarties duomenis
    const currentRequest = ++requestId.current;
    setConnection(INITIAL_CONNECTION_STATE);

    let currentDeployment = deploymentRef.current;
    if (reloadDeployment) {
      try {
        const config = await loadDeployment();
        if (currentRequest !== requestId.current) return;
        if (currentDeployment.status === "ready" && currentDeployment.config.address !== config.address) setTransaction(null);
        currentDeployment = { status: "ready", config };
        deploymentRef.current = currentDeployment;
        setDeployment(currentDeployment);
      } catch (error) {
        if (currentRequest !== requestId.current) return;
        if (!(error instanceof Error && userErrorMessages.has(error.message))) console.error("Deployment loading failed", error);
        currentDeployment = {
          status: "error",
          message: error instanceof Error && userErrorMessages.has(error.message) ? error.message : "Nepavyko įkelti diegimo duomenų.",
        };
        deploymentRef.current = currentDeployment;
        setDeployment(currentDeployment);
        setConnection({ ...INITIAL_CONNECTION_STATE, isLoading: false });
        return;
      }
    }

    const ethereum = window.ethereum;
    if (!ethereum?.isMetaMask) {
      setConnection({ ...INITIAL_CONNECTION_STATE, walletError: "Įdiekite „MetaMask“, kad galėtumėte prijungti piniginę.", isLoading: false });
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
        throw new Error("„MetaMask“ grąžino netinkamą paskyrų sąrašą.");
      }
      if (accounts.length > 0) {
        const selectedAccount: unknown = accounts[0];
        // isAddress tikrina adresa o getAddress suteikia jam checksum formata
        if (typeof selectedAccount !== "string" || !isAddress(selectedAccount)) {
          throw new Error("„MetaMask“ grąžino netinkamą paskyros adresą.");
        }
        account = getAddress(selectedAccount);
      }

      // leidzia komunikuoti su Ethereum tinklu per MetaMask
      const provider = new BrowserProvider(ethereum);
      try {
        chainId = Number((await provider.getNetwork()).chainId);
        if (chainId !== LOCAL_CHAIN_ID) {
          throw new Error("Pasirinkite vietinį „Hardhat“ tinklą (grandinės ID 31337).");
        }
        if (currentDeployment.status === "ready") {
          readingContract = true;
          if (await provider.getCode(currentDeployment.config.address) === "0x") {
            throw new Error("Nurodytu adresu sutartis nerasta. Įdiekite ją iš naujo ir atnaujinkite duomenis.");
          }
          if (account) {
            snapshot = await readMarketplace(currentDeployment.config, provider, account);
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
        const fallback = readingContract ? "Nepavyko nuskaityti sutarties duomenų." : "Nepavyko prijungti „MetaMask“.";
        if (!isRejected && !(error instanceof Error && userErrorMessages.has(error.message))) console.error("Wallet refresh failed", error);
        const message = isRejected ? "Piniginės prijungimas atmestas."
          : error instanceof Error && userErrorMessages.has(error.message) ? error.message : fallback;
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
  }, []);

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
    setTransaction({ phase: "approval", message: "Patvirtinkite transakciją piniginėje „MetaMask“." });

    try {
      const accounts: unknown = await ethereum.request({ method: "eth_accounts" });
      if (!Array.isArray(accounts) || typeof accounts[0] !== "string" ||
          !isAddress(accounts[0]) || getAddress(accounts[0]) !== account) {
        throw new Error("Pasikeitė aktyvi paskyra. Atnaujinkite duomenis ir bandykite dar kartą.");
      }

      const provider = new BrowserProvider(ethereum);
      try {
        if (Number((await provider.getNetwork()).chainId) !== LOCAL_CHAIN_ID) {
          throw new Error("Pasirinkite vietinį „Hardhat“ tinklą (grandinės ID 31337).");
        }
        if (await provider.getCode(deployment.config.address) === "0x") {
          throw new Error("Nurodytu adresu sutartis nerasta. Įdiekite ją iš naujo ir atnaujinkite duomenis.");
        }

        // signer leidzia siusti transakcijas pasirinktos paskyros vardu
        const signer = await provider.getSigner(account);
        if (currentTransaction !== transactionId.current) {
          throw new Error("Pasikeitė aktyvi paskyra. Atnaujinkite duomenis ir bandykite dar kartą.");
        }
        const tx = await sendMarketplaceTransaction(deployment.config, signer, action, snapshot.price, courier);

        if (currentTransaction === transactionId.current) {
          setTransaction({ phase: "pending", message: "Laukiama transakcijos patvirtinimo tinkle." });
        }
        // tx.wait laukia bloko patvirtinimo pries rodant sekme
        const receipt = await tx.wait();
        if (!receipt || receipt.status !== 1) throw new Error("Transakcija nebuvo sėkmingai patvirtinta.");
      } finally {
        provider.destroy();
      }

      if (currentTransaction === transactionId.current) {
        setTransaction({ phase: "success", message: "Transakcija patvirtinta." });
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
        ? { phase: "pending", message: "Ankstesnė transakcija vis dar vykdoma." }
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
  }, [deployment.status, refreshWallet]);

  // prisijungimo statusa nustatome pagal jau turima busena
  let connectionStatus: ConnectionStatus = "disconnected";
  if (connection.isLoading) connectionStatus = "loading";
  else if (!window.ethereum?.isMetaMask) connectionStatus = "missing-wallet";
  else if (deployment.status === "error") connectionStatus = "deployment-error";
  else if (connection.walletError) connectionStatus = "wallet-error";
  else if (connection.readError) connectionStatus = "contract-error";
  else if (connection.account) connectionStatus = "connected";

  const isPending = transaction?.phase === "approval" || transaction?.phase === "pending";

  let emptyMessage = "Prijunkite piniginę, kad matytumėte prekę ir galimus veiksmus.";
  if (deployment.status === "loading" || connection.isLoading) {
    emptyMessage = "Kraunami prekyvietės duomenys…";
  } else if (deployment.status === "error") {
    emptyMessage = deployment.message;
  } else if (!window.ethereum?.isMetaMask) {
    emptyMessage = "Norėdami naudotis prekyviete, įdiekite „MetaMask“.";
  } else if (connection.walletError) {
    emptyMessage = connection.walletError;
  } else if (connection.readError) {
    emptyMessage = connection.readError;
  }

  const transactionFeedback = transaction && (
    <p className={`transaction-message transaction-message--${transaction.phase}`} role={transaction.phase === "error" ? "alert" : "status"}>
      {transaction.message}
    </p>
  );

  return (
    <main className="marketplace-app">
      <div className="app-shell">
        <header className="app-header"><h1>Prekyvietė</h1></header>

        <WalletInfo
          status={connectionStatus}
          account={connection.account}
          chainId={connection.chainId}
          contractAddress={deployment.status === "ready" ? deployment.config.address : null}
          canConnect={!connection.isLoading && !isPending && deployment.status !== "loading" && Boolean(window.ethereum?.isMetaMask)}
          onConnect={() => void refreshWallet(true)}
          onRefresh={() => void refreshWallet(false, true)}
        />

        {connection.account && connection.snapshot && !connection.walletError && deployment.status === "ready" ? (
          <div className="marketplace-layout">
            <OrderDetails account={connection.account} snapshot={connection.snapshot} />
            <div className="action-column">
              <OrderActions
                account={connection.account}
                snapshot={connection.snapshot}
                isPending={isPending}
                onAction={(action, courier) => { void executeTransaction(action, courier); }}
              />
              {transactionFeedback}
            </div>
          </div>
        ) : (
          <section className="state-card" aria-label="Prekyvietės būsena" aria-live="polite">
            <p>{emptyMessage}</p>
            {transactionFeedback}
          </section>
        )}
      </div>
    </main>
  );
}
