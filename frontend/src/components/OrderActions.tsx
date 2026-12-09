import { useState } from "react";
import { getAddress, isAddress, ZeroAddress } from "ethers";
import { OrderStatus } from "../marketplace";
import type { MarketplaceAction, MarketplaceSnapshot } from "../marketplace";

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

  function submitCourier() {
    const trimmedCourier = courierInput.trim();
    if (!isAddress(trimmedCourier)) {
      setCourierError("Enter a valid courier address.");
      return;
    }
    const courier = getAddress(trimmedCourier);
    if (courier === ZeroAddress || courier === snapshot.seller || courier === snapshot.buyer) {
      setCourierError("Courier must differ from the seller and buyer and cannot be the zero address.");
      return;
    }
    setCourierError(null);
    onAction("confirmOrder", courier);
  }

  return (
    <section aria-label="Marketplace actions" className="order-actions">
      <h2>Actions</h2>
      {canPurchase && <button type="button" disabled={isPending} onClick={() => onAction("purchase")}>Purchase</button>}
      {canConfirmOrder && (
        <div className="courier-form">
          <label htmlFor="courier-address">Courier address</label>
          <input
            id="courier-address"
            value={courierInput}
            onChange={(event) => { setCourierInput(event.target.value); setCourierError(null); }}
            disabled={isPending}
            placeholder="0x..."
          />
          <button type="button" disabled={isPending} onClick={submitCourier}>Confirm order</button>
          {courierError && <p role="alert">{courierError}</p>}
        </div>
      )}
      {canConfirmDelivery && <button type="button" disabled={isPending} onClick={() => onAction("confirmDelivery")}>Confirm delivery</button>}
      {canConfirmReceipt && <button type="button" disabled={isPending} onClick={() => onAction("confirmReceipt")}>Confirm receipt</button>}
      {canCancel && <button type="button" disabled={isPending} onClick={() => onAction("cancelOrder")}>Cancel order</button>}
      {canWithdraw && <button type="button" disabled={isPending} onClick={() => onAction("withdraw")}>Withdraw</button>}
      {!hasActions && <p>No actions available for this account.</p>}
    </section>
  );
}
