import { LOCAL_CHAIN_ID } from "../marketplace";
import "./WalletInfo.styles.scss";

export type ConnectionStatus = "loading" | "missing-wallet" | "deployment-error" | "wallet-error" | "contract-error" | "connected" | "disconnected";

const statusLabels: Record<ConnectionStatus, string> = {
  loading: "Tikrinama piniginė",
  "missing-wallet": "„MetaMask“ nerasta",
  "deployment-error": "Sutartis nepasiekiama",
  "wallet-error": "Piniginės klaida",
  "contract-error": "Sutarties klaida",
  connected: "Prijungta",
  disconnected: "Neprijungta",
};

interface WalletInfoProps {
  status: ConnectionStatus;
  account: string | null;
  chainId: number | null;
  contractAddress: string | null;
  canConnect: boolean;
  onConnect: () => void;
  onRefresh: () => void;
}

function shortAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export default function WalletInfo({ status, account, chainId, contractAddress, canConnect, onConnect, onRefresh }: WalletInfoProps) {
  const statusTone = status === "connected" ? "connected" : status === "loading" ? "loading" : "attention";

  return (
    <section aria-label="Piniginė" className="wallet-info">
      <div className="wallet-heading">
        <div>
          <h2>Piniginė</h2>
        </div>
        <span className={`connection-status connection-status--${statusTone}`}>{statusLabels[status]}</span>
      </div>
      <div className="wallet-facts">
        <div>
          <span className="fact-label">Aktyvi paskyra</span>
          {account ? (
            <details className="address-disclosure">
              <summary aria-label={`Aktyvi paskyra ${account}`}>{shortAddress(account)}</summary>
              <code>{account}</code>
            </details>
          ) : <strong>Neprijungta</strong>}
        </div>
        <div>
          <span className="fact-label">Tinklas</span>
          <strong>{chainId === null ? "Nežinomas" : chainId === LOCAL_CHAIN_ID ? `Vietinis „Hardhat“ · ${chainId}` : `Grandinė ${chainId}`}</strong>
        </div>
        <div>
          <span className="fact-label">Sutarties adresas</span>
          {contractAddress ? (
            <details className="address-disclosure">
              <summary aria-label={`Sutarties adresas ${contractAddress}`}>{shortAddress(contractAddress)}</summary>
              <code>{contractAddress}</code>
            </details>
          ) : <strong>Nepasiekiama</strong>}
        </div>
      </div>
      <button type="button" className="button-secondary" onClick={account ? onRefresh : onConnect} disabled={!canConnect}>
        {account ? "Atnaujinti duomenis" : "Prijungti piniginę"}
      </button>
    </section>
  );
}
