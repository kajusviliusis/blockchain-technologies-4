import { ZeroAddress } from "ethers";
import { formatEth, ORDER_STATUS_LABELS, OrderStatus } from "../marketplace";
import type { MarketplaceSnapshot } from "../marketplace";
import "./OrderDetails.styles.scss";

const progressStages = [
  OrderStatus.Available,
  OrderStatus.Purchased,
  OrderStatus.Confirmed,
  OrderStatus.Delivered,
  OrderStatus.Completed,
];

interface OrderDetailsProps {
  account: string;
  snapshot: MarketplaceSnapshot;
}

function showAddress(address: string): string {
  return address === ZeroAddress ? "Nepaskirtas" : address;
}

export default function OrderDetails({ account, snapshot }: OrderDetailsProps) {
  // vaidmuo nustatomas pagal sutarties adresus o ne pagal Hardhat paskyros numeri
  let role = "Stebėtojas";
  if (account === snapshot.seller) role = "Pardavėjas";
  else if (account === snapshot.buyer) role = "Pirkėjas";
  else if (account === snapshot.courier) role = "Kurjeris";
  else if (snapshot.status === OrderStatus.Available) role = "Galimas pirkėjas";

  // formatEth skirtas rodymui o saugomos sumos lieka bigint
  return (
    <section aria-label="Užsakymo informacija" className="order-details">
      <header className="product-heading">
        <div>
          <h2>{snapshot.productName}</h2>
        </div>
        <div className="product-price">
          <span>Kaina</span>
          <strong>{formatEth(snapshot.price)} ETH</strong>
        </div>
      </header>

      <div className="order-state">
        <div>
          <span className="fact-label">Užsakymo būsena</span>
          <strong className={snapshot.status === OrderStatus.Cancelled ? "status-badge status-badge--cancelled" : snapshot.status === OrderStatus.Completed ? "status-badge status-badge--completed" : "status-badge"}>
            {ORDER_STATUS_LABELS[snapshot.status]}
          </strong>
        </div>
        <div>
          <span className="fact-label">Jūsų vaidmuo</span>
          <strong className="role-badge">{role}</strong>
        </div>
      </div>

      <div className="detail-group">
        <h3>Užsakymo eiga</h3>
        {/* busena Cancelled sustabdo eiga po pirkimo */}
        <ol className="order-progress" aria-label="Užsakymo eiga">
          {progressStages.map((stage) => {
            const isCurrent = snapshot.status === stage;
            const isComplete = stage < (snapshot.status === OrderStatus.Cancelled ? OrderStatus.Confirmed : snapshot.status);
            return (
              <li key={stage} className={isCurrent ? "current" : isComplete ? "complete" : "upcoming"} aria-current={isCurrent ? "step" : undefined}>
                <span className="progress-marker" aria-hidden="true">{isComplete ? "✓" : stage + 1}</span>
                <span className="visually-hidden">{isComplete ? "Baigta: " : isCurrent ? "Dabartinė: " : "Būsima: "}</span>
                <span>{ORDER_STATUS_LABELS[stage]}</span>
              </li>
            );
          })}
        </ol>
        {snapshot.status === OrderStatus.Cancelled && <p className="cancelled-note">Užsakymas atšauktas. Vėlesni etapai neįvyko.</p>}
      </div>

      <div className="detail-group">
        <h3>Lėšos</h3>
        <dl className="financial-summary">
          <div><dt>Rezervuota suma</dt><dd>{formatEth(snapshot.escrowedAmount)} ETH</dd></div>
          <div><dt>Sutarties balansas</dt><dd>{formatEth(snapshot.contractBalance)} ETH</dd></div>
          <div><dt>Galima atsiimti</dt><dd>{formatEth(snapshot.activeAccountCredit)} ETH</dd></div>
        </dl>
      </div>

      <div className="detail-group">
        <h3>Dalyviai</h3>
        <dl className="participant-list">
          <div><dt>Pardavėjas</dt><dd><code>{showAddress(snapshot.seller)}</code></dd></div>
          <div><dt>Pirkėjas</dt><dd><code>{showAddress(snapshot.buyer)}</code></dd></div>
          <div><dt>Kurjeris</dt><dd><code>{showAddress(snapshot.courier)}</code></dd></div>
        </dl>
      </div>
    </section>
  );
}
