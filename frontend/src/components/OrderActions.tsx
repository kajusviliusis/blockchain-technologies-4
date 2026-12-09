import { useState } from "react";
import { getAddress, isAddress, ZeroAddress } from "ethers";
import { formatEth, OrderStatus } from "../marketplace";
import type { MarketplaceAction, MarketplaceSnapshot } from "../marketplace";
import "./OrderActions.styles.scss";

interface OrderActionsProps {
  account: string;
  snapshot: MarketplaceSnapshot;
  isPending: boolean;
  onAction: (action: MarketplaceAction, courier?: string) => void;
}

export default function OrderActions({ account, snapshot, isPending, onAction }: OrderActionsProps) {
  const [courierInput, setCourierInput] = useState("");
  const [courierError, setCourierError] = useState<string | null>(null);

  // mygtukai priklauso nuo sutarties busenos ir aktyvaus adreso
  const canPurchase = snapshot.status === OrderStatus.Available && account !== snapshot.seller;
  const canConfirmOrder = snapshot.status === OrderStatus.Purchased && account === snapshot.seller;
  const canConfirmDelivery = snapshot.status === OrderStatus.Confirmed && account === snapshot.courier;
  const canConfirmReceipt = snapshot.status === OrderStatus.Delivered && account === snapshot.buyer;
  const canCancel = snapshot.status === OrderStatus.Purchased && account === snapshot.buyer;
  const canWithdraw = snapshot.activeAccountCredit > 0n;
  const hasActions = canPurchase || canConfirmOrder || canConfirmDelivery || canConfirmReceipt || canCancel || canWithdraw;

  const nextStep = [
    canPurchase ? "" : "Laukiama pirkėjo.",
    canConfirmOrder || canCancel ? "" : "Laukiama pardavėjo sprendimo.",
    canConfirmDelivery ? "" : "Laukiama kurjerio.",
    canConfirmReceipt ? "" : "Laukiama pirkėjo.",
    "",
    "",
  ][snapshot.status];

  function submitCourier() {
    const trimmedCourier = courierInput.trim();
    if (!isAddress(trimmedCourier)) {
      setCourierError("Įveskite tinkamą kurjerio adresą.");
      return;
    }
    const courier = getAddress(trimmedCourier);
    if (courier === ZeroAddress || courier === snapshot.seller || courier === snapshot.buyer) {
      setCourierError("Kurjerio adresas negali būti nulinis ar sutapti su pardavėjo arba pirkėjo adresu.");
      return;
    }
    setCourierError(null);
    onAction("confirmOrder", courier);
  }

  return (
    <section aria-label="Galimi veiksmai" className="order-actions">
      <div>
        <h2>Galimi veiksmai</h2>
        {nextStep && <p className="action-guidance">{nextStep}</p>}
      </div>
      {canPurchase && <button type="button" disabled={isPending} onClick={() => onAction("purchase")}>Pirkti už {formatEth(snapshot.price)} ETH</button>}
      {canConfirmOrder && (
        <div className="courier-form">
          <label htmlFor="courier-address">Kurjerio adresas</label>
          <p id="courier-help" className="field-help">Adresas turi skirtis nuo pardavėjo ir pirkėjo adresų.</p>
          <input
            id="courier-address"
            value={courierInput}
            onChange={(event) => { setCourierInput(event.target.value); setCourierError(null); }}
            disabled={isPending}
            placeholder="0x..."
            aria-invalid={Boolean(courierError)}
            aria-describedby={courierError ? "courier-help courier-error" : "courier-help"}
          />
          <button type="button" disabled={isPending} onClick={submitCourier}>Patvirtinti užsakymą</button>
          {courierError && <p id="courier-error" role="alert">{courierError}</p>}
        </div>
      )}
      {canConfirmDelivery && <button type="button" disabled={isPending} onClick={() => onAction("confirmDelivery")}>Patvirtinti pristatymą</button>}
      {canConfirmReceipt && <button type="button" disabled={isPending} onClick={() => onAction("confirmReceipt")}>Patvirtinti gavimą</button>}
      {canCancel && <button className="button-danger" type="button" disabled={isPending} onClick={() => onAction("cancelOrder")}>Atšaukti užsakymą</button>}
      {canWithdraw && <button type="button" disabled={isPending} onClick={() => onAction("withdraw")}>Atsiimti {formatEth(snapshot.activeAccountCredit)} ETH</button>}
      {!hasActions && <p className="empty-actions">Šiuo metu negalite atlikti jokių veiksmų.</p>}
    </section>
  );
}
