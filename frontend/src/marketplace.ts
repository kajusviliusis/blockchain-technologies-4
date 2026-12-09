import { getAddress, isAddress } from "ethers";

export const LOCAL_CHAIN_ID = 31337;

// deployment.json failo duomenu struktura
export interface DeploymentConfig {
  address: string;
  chainId: number;
  abi: Array<unknown>;
}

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
    throw new Error("Invalid deployment configuration. Run npm run deploy again.");
  }

  // graziname adresa checksum formatu
  return { address: getAddress(value.address), chainId: value.chainId, abi: value.abi };
}

// nuskaitome konfiguracija nenaudodami cache
export async function loadDeployment(): Promise<DeploymentConfig> {
  const response = await fetch("/deployment.json", { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Deployment configuration is missing. Run npm run deploy.");
  }

  const data: unknown = await response.json();
  return parseDeployment(data);
}
