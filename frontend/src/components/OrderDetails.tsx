import { formatEther, ZeroAddress } from "ethers";
import { OrderStatus } from "../marketplace";
import type { MarketplaceSnapshot } from "../marketplace";

interface OrderDetailsProps {
  account: string;
  snapshot: MarketplaceSnapshot;
}

function showAddress(address: string): string {
  return address === ZeroAddress ? "Not assigned" : address;
}

export default function OrderDetails({ account, snapshot }: OrderDetailsProps) {
  // vaidmuo nustatomas pagal sutarties adresus o ne pagal Hardhat paskyros numeri
  let role = "Viewer";
  if (account === snapshot.seller) role = "Seller";
  else if (account === snapshot.buyer) role = "Buyer";
  else if (account === snapshot.courier) role = "Courier";
  else if (snapshot.status === OrderStatus.Available) role = "Potential buyer";

  // formatEther skirtas rodymui o saugomos sumos lieka bigint
  return (
    <section aria-label="Order details" className="order-details">
      <h2>Order details</h2>
      <dl>
        <dt>Product</dt><dd>{snapshot.productName}</dd>
        <dt>Price</dt><dd>{formatEther(snapshot.price)} ETH</dd>
        <dt>Status</dt><dd>{OrderStatus[snapshot.status]}</dd>
        <dt>Your role</dt><dd>{role}</dd>
        <dt>Seller</dt><dd>{showAddress(snapshot.seller)}</dd>
        <dt>Buyer</dt><dd>{showAddress(snapshot.buyer)}</dd>
        <dt>Courier</dt><dd>{showAddress(snapshot.courier)}</dd>
        <dt>Escrow</dt><dd>{formatEther(snapshot.escrowedAmount)} ETH</dd>
        <dt>Contract balance</dt><dd>{formatEther(snapshot.contractBalance)} ETH</dd>
        <dt>Your credit</dt><dd>{formatEther(snapshot.activeAccountCredit)} ETH</dd>
      </dl>
    </section>
  );
}
