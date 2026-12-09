import { Contract, formatEther, getAddress, isAddress } from "ethers";
import type { BrowserProvider, ContractTransactionResponse, Signer } from "ethers";

export const LOCAL_CHAIN_ID = 31337;

// deployment.json failo duomenu struktura
export interface DeploymentConfig {
  address: string;
  chainId: number;
  abi: Array<unknown>;
}

// reiksmes atitinka Solidity enum OrderStatus tvarka
export enum OrderStatus {
  Available,
  Purchased,
  Confirmed,
  Delivered,
  Completed,
  Cancelled,
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  [OrderStatus.Available]: "Galima įsigyti",
  [OrderStatus.Purchased]: "Apmokėtas",
  [OrderStatus.Confirmed]: "Patvirtintas",
  [OrderStatus.Delivered]: "Pristatytas",
  [OrderStatus.Completed]: "Užbaigtas",
  [OrderStatus.Cancelled]: "Atšauktas",
};

export function formatEth(value: bigint): string {
  return formatEther(value).replace(".", ",");
}

// bigint islaiko tikslias wei sumas be slankiojo kablelio paklaidu
export interface MarketplaceSnapshot {
  productName: string;
  price: bigint;
  seller: string;
  buyer: string;
  courier: string;
  status: OrderStatus;
  escrowedAmount: bigint;
  activeAccountCredit: bigint;
  contractBalance: bigint;
}

export type MarketplaceAction = "purchase" | "confirmOrder" | "confirmDelivery" | "confirmReceipt" | "cancelOrder" | "withdraw";

// patikriname ar gauti duomenys atitinka reikiama struktura
function parseDeployment(value: unknown): DeploymentConfig {
  if (
    typeof value !== "object" ||
    value === null ||
    !("address" in value) ||
    typeof value.address !== "string" ||
    !isAddress(value.address) ||
    !("chainId" in value) ||
    value.chainId !== LOCAL_CHAIN_ID ||
    !("abi" in value) ||
    !Array.isArray(value.abi) ||
    value.abi.length === 0
  ) {
    throw new Error("Netinkami diegimo duomenys. Dar kartą vykdykite npm run deploy.");
  }

  // graziname adresa checksum formatu
  return { address: getAddress(value.address), chainId: value.chainId, abi: value.abi };
}

// nuskaitome konfiguracija nenaudodami cache
export async function loadDeployment(): Promise<DeploymentConfig> {
  const response = await fetch("/deployment.json", { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Nerasti diegimo duomenys. Vykdykite npm run deploy.");
  }

  const data: unknown = await response.json();
  return parseDeployment(data);
}

export async function readMarketplace(config: DeploymentConfig, provider: BrowserProvider, account: string): Promise<MarketplaceSnapshot> {
  // ethers Contract sujungia diegimo adresa ABI ir teikeja
  const contract = new Contract(config.address, JSON.stringify(config.abi), provider);

  // public Solidity laukai turi automatinius getter metodus
  // su Promise.all nepriklausomus duomenis nuskaitome kartu
  const [name, price, seller, order, credit, balance]: Array<unknown> = await Promise.all([
    contract.productName(),
    contract.price(),
    contract.seller(),
    contract.order(),
    contract.credits(account),
    provider.getBalance(config.address),
  ]);

  // tikriname pagrindinius atsakymu tipus pries juos rodydami
  if (
    typeof name !== "string" ||
    typeof price !== "bigint" ||
    typeof seller !== "string" ||
    !Array.isArray(order) || order.length !== 4 ||
    typeof credit !== "bigint" ||
    typeof balance !== "bigint"
  ) {
    throw new Error("Nepavyko nuskaityti prekyvietės duomenų.");
  }

  const [buyer, courier, status, escrowedAmount]: Array<unknown> = order;
  if (
    typeof buyer !== "string" || typeof courier !== "string" ||
    typeof status !== "bigint" || status < 0n || status > BigInt(OrderStatus.Cancelled) ||
    typeof escrowedAmount !== "bigint"
  ) {
    throw new Error("Netinkami užsakymo duomenys.");
  }

  return {
    productName: name,
    price,
    seller: getAddress(seller),
    buyer: getAddress(buyer),
    courier: getAddress(courier),
    status: Number(status) as OrderStatus,
    escrowedAmount,
    activeAccountCredit: credit,
    contractBalance: balance,
  };
}

export async function sendMarketplaceTransaction(
  config: DeploymentConfig,
  signer: Signer,
  action: MarketplaceAction,
  price: bigint,
  courier?: string,
): Promise<ContractTransactionResponse> {
  const contract = new Contract(config.address, JSON.stringify(config.abi), signer);

  switch (action) {
    case "purchase":
      // value perduoda tikslia bigint kaina wei vienetais
      return contract.getFunction("purchase").send({ value: price });
    case "confirmOrder":
      if (!courier) throw new Error("Įveskite kurjerio adresą.");
      return contract.getFunction("confirmOrder").send(courier);
    case "confirmDelivery":
      return contract.getFunction("confirmDelivery").send();
    case "confirmReceipt":
      return contract.getFunction("confirmReceipt").send();
    case "cancelOrder":
      return contract.getFunction("cancelOrder").send();
    case "withdraw":
      return contract.getFunction("withdraw").send();
  }
}
