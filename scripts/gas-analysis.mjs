import { readFile } from "node:fs/promises";
import { ethers } from "ethers";

const rpcUrl = "http://127.0.0.1:8545";
const productName = "Mechaninė klaviatūra";
const price = ethers.parseEther("1");

async function main() {
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== 31337n) throw new Error("Expected local Hardhat chain ID 31337");

    const { abi, bytecode } = JSON.parse(await readFile("artifacts/Marketplace.json", "utf8"));
    const [seller, buyer, courier] = await provider.listAccounts();
    if (!seller || !buyer || !courier) throw new Error("Three unlocked Hardhat accounts are required");

    // kiekvienam matavimui diegiame nauja sutarti
    const factory = new ethers.ContractFactory(abi, bytecode, seller);
    const contract = await factory.deploy(productName, price);
    await contract.waitForDeployment();
    const address = await contract.getAddress();

    // eth_call leidzia nuskaityti sutarties duomenis be transakcijos
    const data = contract.interface.encodeFunctionData("price");
    const result = await provider.send("eth_call", [{ to: address, data }, "latest"]);
    const [readPrice] = contract.interface.decodeFunctionResult("price", result);

    // purchase value yra prekes kaina o gas mokestis skaiciuojamas atskirai
    const purchaseReceipt = await (await contract.connect(buyer).purchase({ value: price })).wait();
    const confirmOrderReceipt = await (await contract.confirmOrder(await courier.getAddress())).wait();
    await (await contract.connect(courier).confirmDelivery()).wait();
    await (await contract.connect(buyer).confirmReceipt()).wait();
    const withdrawReceipt = await (await contract.withdraw()).wait();

    console.log(`Network: Hardhat (${network.chainId})`);
    console.log(`Contract: ${address}`);
    console.log(`Product: ${productName}`);
    console.log(`Purchase value: ${price} wei (${ethers.formatEther(price)} ETH)`);
    console.log(`eth_call price(): data=${data} result=${result} decoded=${readPrice} wei (${ethers.formatEther(readPrice)} ETH)`);

    for (const [name, receipt] of [
      ["purchase()", purchaseReceipt],
      ["confirmOrder()", confirmOrderReceipt],
      ["withdraw()", withdrawReceipt],
    ]) {
      if (!receipt || receipt.status !== 1) {
        throw new Error(`${name} was not confirmed on the measured contract`);
      }
      // faktinis mokestis yra sunaudotas gas padaugintas is gas kainos
      const feeWei = receipt.gasUsed * receipt.gasPrice;
      console.log(`${name}: hash=${receipt.hash} gasUsed=${receipt.gasUsed} effectiveGasPrice=${receipt.gasPrice} wei fee=${feeWei} wei (${ethers.formatEther(feeWei)} ETH)`);
    }
  } finally {
    provider.destroy();
  }
}

main().catch((error) => {
  console.error(`Gas analysis failed: ${error.message}`);
  process.exitCode = 1;
});
