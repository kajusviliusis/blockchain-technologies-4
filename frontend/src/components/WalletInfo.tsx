interface WalletInfoProps {
  status: string;
  account: string | null;
  chainId: number | null;
  contractAddress: string | null;
  canConnect: boolean;
  onConnect: () => void;
}

export default function WalletInfo({ status, account, chainId, contractAddress, canConnect, onConnect }: WalletInfoProps) {
  return (
    <section aria-label="Wallet connection">
      <h2>Wallet</h2>
      <p>Status: {status}</p>
      <p>Account: {account ?? "Not connected"}</p>
      <p>Network: {chainId === null ? "Unknown" : `Chain ${chainId}`}</p>
      <p>Contract: {contractAddress ?? "Unavailable"}</p>
      <button type="button" onClick={onConnect} disabled={!canConnect}>
        Connect Wallet
      </button>
    </section>
  );
}
