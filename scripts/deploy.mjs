import { mkdir, readFile, writeFile } from "node:fs/promises";
import { ethers } from "ethers";

const rpcUrl = "http://127.0.0.1:8545";
const productName = "Mechaninė klaviatūra";
const price = ethers.parseEther("1");

async function main() {
  // prisijungiame prie vietinio Ethereum tinklo per RPC
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== 31337n) {
      throw new Error(`Wrong chain ID: expected 31337 but received ${network.chainId}`);
    }

    const { abi, bytecode } = JSON.parse(await readFile("artifacts/Marketplace.json", "utf8"));
    // gauname Hardhat testinius accounts
    const accounts = await provider.listAccounts();
    if (accounts.length < 4) {
      throw new Error("Local node must provide at least four unlocked accounts");
    }
    const [seller, buyer, courier, unrelated] = accounts;

    // sukuriame nauja sutarties instance blockchaine
    const factory = new ethers.ContractFactory(abi, bytecode, seller);
    const contract = await factory.deploy(productName, price);
    await contract.waitForDeployment();
    const address = await contract.getAddress();

    // issaugome tuos pacius diegimo duomenis abiem failams
    const deploymentData = `${JSON.stringify({ address, chainId: Number(network.chainId), abi }, null, 2)}\n`;
    await mkdir("frontend/public", { recursive: true });
    await writeFile("deployment.json", deploymentData);
    await writeFile("frontend/public/deployment.json", deploymentData);

    console.log(`Contract: ${address}`);
    console.log(`Product: ${productName}`);
    console.log(`Price: ${ethers.formatEther(price)} ETH (${price} wei)`);
    console.log(`Chain ID: ${network.chainId}`);
    console.log(`Seller (account 0): ${await seller.getAddress()}`);
    console.log(`Buyer (account 1): ${await buyer.getAddress()}`);
    console.log(`Courier (account 2): ${await courier.getAddress()}`);
    console.log(`Unrelated (account 3): ${await unrelated.getAddress()}`);
  } finally {
    provider.destroy();
  }
}

main().catch((error) => {
  console.error(`Deployment failed: ${error.message}`);
  process.exitCode = 1;
});
