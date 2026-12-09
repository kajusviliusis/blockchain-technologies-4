import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ethers } from "ethers";
import solc from "solc";

const productName = "Mechanical Keyboard";
const price = ethers.parseEther("1");
const status = { available: 0n, purchased: 1n, confirmed: 2n, delivered: 3n, completed: 4n, cancelled: 5n };

let provider;
let artifact;
let receiverArtifact;
let seller;
let buyer;
let courier;
let unrelated;
let contract;

before(async () => {
  provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545", undefined, { cacheTimeout: -1 });
  assert.equal((await provider.getNetwork()).chainId, 31337n);
  artifact = JSON.parse(await readFile("artifacts/Marketplace.json", "utf8"));
  const receiverSource = await readFile("tests/fixtures/WithdrawalReceiver.sol", "utf8");
  const receiverInput = {
    language: "Solidity",
    sources: { "WithdrawalReceiver.sol": { content: receiverSource } },
    settings: { outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
  };
  const receiverOutput = JSON.parse(solc.compile(JSON.stringify(receiverInput)));
  assert.equal(receiverOutput.errors?.filter((error) => error.severity === "error").length ?? 0, 0);
  const compiledReceiver = receiverOutput.contracts["WithdrawalReceiver.sol"].WithdrawalReceiver;
  receiverArtifact = { abi: compiledReceiver.abi, bytecode: `0x${compiledReceiver.evm.bytecode.object}` };
  [seller, buyer, courier, unrelated] = await provider.listAccounts();
  assert.ok(unrelated, "Four unlocked accounts are required");
});

after(() => provider?.destroy());

beforeEach(async () => {
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, seller);
  contract = await factory.deploy(productName, price);
  await contract.waitForDeployment();
});

function assertEvent(receipt, name, expectedArgs) {
  const events = receipt.logs.map((log) => contract.interface.parseLog(log)).filter((event) => event?.name === name);
  assert.equal(events.length, 1, `${name} event count`);
  assert.deepEqual([...events[0].args], expectedArgs);
}

async function snapshot() {
  return {
    order: [...await contract.order()],
    sellerCredit: await contract.credits(await seller.getAddress()),
    buyerCredit: await contract.credits(await buyer.getAddress()),
    balance: await provider.getBalance(await contract.getAddress()),
  };
}

async function deployReceiver() {
  const factory = new ethers.ContractFactory(receiverArtifact.abi, receiverArtifact.bytecode, seller);
  const receiver = await factory.deploy(await contract.getAddress());
  await receiver.waitForDeployment();
  return receiver;
}

describe("Marketplace", () => {
  test("deployment stores the product and starts with an empty available order", async () => {
    assert.equal(await contract.seller(), await seller.getAddress());
    assert.equal(await contract.productName(), productName);
    assert.equal(await contract.price(), price);
    assert.deepEqual([...await contract.order()], [ethers.ZeroAddress, ethers.ZeroAddress, status.available, 0n]);
    assert.equal(await contract.credits(await seller.getAddress()), 0n);
    assert.equal(await contract.credits(await buyer.getAddress()), 0n);
    assert.equal(await provider.getBalance(await contract.getAddress()), 0n);
    assertEvent(await contract.deploymentTransaction().wait(), "ProductListed", [productName, price]);
  });

  test("successful order credits the seller and pays on withdrawal", async () => {
    const buyerAddress = await buyer.getAddress();
    const courierAddress = await courier.getAddress();
    const sellerAddress = await seller.getAddress();

    const purchaseReceipt = await (await contract.connect(buyer).purchase({ value: price })).wait();
    assertEvent(purchaseReceipt, "OrderPurchased", [buyerAddress, price]);
    assert.deepEqual([...await contract.order()], [buyerAddress, ethers.ZeroAddress, status.purchased, price]);
    assert.equal(await provider.getBalance(await contract.getAddress()), price);

    const confirmReceipt = await (await contract.confirmOrder(courierAddress)).wait();
    assertEvent(confirmReceipt, "OrderConfirmed", [courierAddress]);
    assert.equal((await contract.order()).status, status.confirmed);
    assert.equal(await contract.credits(sellerAddress), 0n);

    const deliveryReceipt = await (await contract.connect(courier).confirmDelivery()).wait();
    assertEvent(deliveryReceipt, "OrderDelivered", [courierAddress]);
    assert.equal((await contract.order()).status, status.delivered);

    const completionReceipt = await (await contract.connect(buyer).confirmReceipt()).wait();
    assertEvent(completionReceipt, "OrderCompleted", [buyerAddress]);
    assert.deepEqual([...await contract.order()], [buyerAddress, courierAddress, status.completed, 0n]);
    assert.equal(await contract.credits(sellerAddress), price);
    assert.equal(await provider.getBalance(await contract.getAddress()), price);

    const balanceBefore = await provider.getBalance(sellerAddress);
    const withdrawalReceipt = await (await contract.withdraw()).wait();
    assertEvent(withdrawalReceipt, "FundsWithdrawn", [sellerAddress, price]);
    const balanceAfter = await provider.getBalance(sellerAddress, withdrawalReceipt.blockNumber);
    assert.equal(balanceAfter + withdrawalReceipt.fee - balanceBefore, price);
    assert.equal(await contract.credits(sellerAddress), 0n);
    assert.equal(await provider.getBalance(await contract.getAddress(), withdrawalReceipt.blockNumber), 0n);
    assert.equal((await contract.order()).status, status.completed);
  });

  test("cancellation credits the buyer and refunds on withdrawal", async () => {
    const buyerAddress = await buyer.getAddress();
    await (await contract.connect(buyer).purchase({ value: price })).wait();

    const cancelReceipt = await (await contract.connect(buyer).cancelOrder()).wait();
    assertEvent(cancelReceipt, "OrderCancelled", [buyerAddress]);
    assert.deepEqual([...await contract.order()], [buyerAddress, ethers.ZeroAddress, status.cancelled, 0n]);
    assert.equal(await contract.credits(buyerAddress), price);
    assert.equal(await provider.getBalance(await contract.getAddress()), price);

    const balanceBefore = await provider.getBalance(buyerAddress);
    const withdrawalReceipt = await (await contract.connect(buyer).withdraw()).wait();
    assertEvent(withdrawalReceipt, "FundsWithdrawn", [buyerAddress, price]);
    const balanceAfter = await provider.getBalance(buyerAddress, withdrawalReceipt.blockNumber);
    assert.equal(balanceAfter + withdrawalReceipt.fee - balanceBefore, price);
    assert.equal(await contract.credits(buyerAddress), 0n);
    assert.equal(await provider.getBalance(await contract.getAddress(), withdrawalReceipt.blockNumber), 0n);
    assert.equal((await contract.order()).status, status.cancelled);
  });

  test("underpayment and overpayment leave the product available", async () => {
    const before = await snapshot();
    for (const amount of [price - 1n, price + 1n]) {
      await assert.rejects(contract.connect(buyer).purchase({ value: amount }), /Incorrect payment amount/);
      assert.deepEqual(await snapshot(), before);
    }
  });

  test("seller cannot purchase their own product", async () => {
    const before = await snapshot();

    await assert.rejects(async () => {
      const tx = await contract.purchase({ value: price });
      await tx.wait();
    }, /Seller cannot purchase/);

    assert.deepEqual(await snapshot(), before);
  });

  test("second purchase cannot replace the buyer or escrow", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    const before = await snapshot();

    await assert.rejects(async () => {
      const tx = await contract.connect(unrelated).purchase({ value: price });
      await tx.wait();
    }, /Invalid order status/);

    assert.deepEqual(await snapshot(), before);
  });

  test("unrelated account cannot confirm delivery", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    await (await contract.confirmOrder(await courier.getAddress())).wait();

    const before = await snapshot();

    await assert.rejects(contract.connect(unrelated).confirmDelivery(), /Only courier/);

    assert.deepEqual(await snapshot(), before);
  });

  test("buyer cannot confirm receipt before delivery", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    await (await contract.confirmOrder(await courier.getAddress())).wait();
    const before = await snapshot();

    await assert.rejects(contract.connect(buyer).confirmReceipt(), /Invalid order status/);

    assert.deepEqual(await snapshot(), before);
  });

  test("buyer cannot cancel after seller confirmation", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    await (await contract.confirmOrder(await courier.getAddress())).wait();

    const before = await snapshot();

    await assert.rejects(contract.connect(buyer).cancelOrder(), /Invalid order status/);

    assert.deepEqual(await snapshot(), before);
  });

  test("second withdrawal is rejected without another payment", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    await (await contract.connect(buyer).cancelOrder()).wait();
    await (await contract.connect(buyer).withdraw()).wait();

    const before = await snapshot();

    await assert.rejects(contract.connect(buyer).withdraw(), /No funds to withdraw/);

    assert.deepEqual(await snapshot(), before);
  });

  test("unrelated account cannot confirm a purchased order", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    const before = await snapshot();

    await assert.rejects(async () => {
      const tx = await contract.connect(unrelated).confirmOrder(await courier.getAddress());
      await tx.wait();
    }, /Only seller/);

    assert.deepEqual(await snapshot(), before);
  });

  test("unrelated account cannot confirm receipt", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    await (await contract.confirmOrder(await courier.getAddress())).wait();
    await (await contract.connect(courier).confirmDelivery()).wait();
    const before = await snapshot();

    await assert.rejects(async () => {
      const tx = await contract.connect(unrelated).confirmReceipt();
      await tx.wait();
    }, /Only buyer/);

    assert.deepEqual(await snapshot(), before);
  });

  test("zero, seller and buyer addresses cannot be couriers", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    const before = await snapshot();

    for (const [address, reason] of [
      [ethers.ZeroAddress, /Courier cannot be zero address/],
      [await seller.getAddress(), /Courier must be distinct/],
      [await buyer.getAddress(), /Courier must be distinct/],
    ]) {
      await assert.rejects(async () => {
        const tx = await contract.confirmOrder(address);
        await tx.wait();
      }, reason);
      assert.deepEqual(await snapshot(), before);
    }
  });

  test("unrelated account cannot cancel a purchased order", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    const before = await snapshot();

    await assert.rejects(async () => {
      const tx = await contract.connect(unrelated).cancelOrder();
      await tx.wait();
    }, /Only buyer/);

    assert.deepEqual(await snapshot(), before);
  });

  test("second receipt confirmation cannot increase seller credit", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    await (await contract.confirmOrder(await courier.getAddress())).wait();
    await (await contract.connect(courier).confirmDelivery()).wait();
    await (await contract.connect(buyer).confirmReceipt()).wait();
    const before = await snapshot();

    await assert.rejects(async () => {
      const tx = await contract.connect(buyer).confirmReceipt();
      await tx.wait();
    }, /Invalid order status/);

    assert.equal(await contract.credits(await seller.getAddress()), price);
    assert.deepEqual(await snapshot(), before);
  });

  test("unrelated account cannot withdraw seller credit", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    await (await contract.confirmOrder(await courier.getAddress())).wait();
    await (await contract.connect(courier).confirmDelivery()).wait();
    await (await contract.connect(buyer).confirmReceipt()).wait();
    const before = await snapshot();

    await assert.rejects(async () => {
      const tx = await contract.connect(unrelated).withdraw();
      await tx.wait();
    }, /No funds to withdraw/);

    assert.equal(await contract.credits(await unrelated.getAddress()), 0n);
    assert.deepEqual(await snapshot(), before);
  });

  test("constructor rejects an empty product name", async () => {
    const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, seller);

    await assert.rejects(factory.deploy("", price), /Product name is required/);
  });

  test("constructor rejects a zero price", async () => {
    const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, seller);

    await assert.rejects(factory.deploy(productName, 0n), /Price must be positive/);
  });

  test("seller cannot withdraw before buyer confirms receipt", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    await (await contract.confirmOrder(await courier.getAddress())).wait();
    await (await contract.connect(courier).confirmDelivery()).wait();
    const before = await snapshot();

    await assert.rejects(contract.withdraw(), /No funds to withdraw/);

    assert.deepEqual(await snapshot(), before);
  });

  test("courier cannot confirm delivery twice", async () => {
    await (await contract.connect(buyer).purchase({ value: price })).wait();
    await (await contract.confirmOrder(await courier.getAddress())).wait();
    await (await contract.connect(courier).confirmDelivery()).wait();
    const before = await snapshot();

    await assert.rejects(contract.connect(courier).confirmDelivery(), /Invalid order status/);

    assert.deepEqual(await snapshot(), before);
  });

  test("failed ETH transfer preserves withdrawal credit", async () => {
    const receiver = await deployReceiver();
    const receiverAddress = await receiver.getAddress();
    await (await receiver.connect(buyer).purchase({ value: price })).wait();
    await (await receiver.cancelOrder()).wait();
    await (await receiver.setRejectEther(true)).wait();
    const before = await snapshot();
    assert.equal(await contract.credits(receiverAddress), price);
    assert.equal(await provider.getBalance(receiverAddress), 0n);

    // atmetus ETH pervedima kreditas lieka nepakeistas
    await assert.rejects(receiver.withdraw(), /Transfer failed/);

    assert.deepEqual(await snapshot(), before);
    assert.equal(await contract.credits(receiverAddress), price);
    assert.equal(await provider.getBalance(receiverAddress), 0n);
    await (await receiver.setRejectEther(false)).wait();
    await (await receiver.withdraw()).wait();
    assert.equal(await contract.credits(receiverAddress), 0n);
    assert.equal(await provider.getBalance(await contract.getAddress()), 0n);
    assert.equal(await provider.getBalance(receiverAddress), price);
  });

  test("reentrant withdrawal cannot take funds twice", async () => {
    const receiver = await deployReceiver();
    const receiverAddress = await receiver.getAddress();
    await (await receiver.connect(buyer).purchase({ value: price })).wait();
    await (await receiver.cancelOrder()).wait();
    await (await receiver.setReenter(true)).wait();
    assert.equal(await contract.credits(receiverAddress), price);
    assert.equal(await provider.getBalance(receiverAddress), 0n);

    // gavus ETH bandoma atsiimti lesas dar karta
    await (await receiver.withdraw()).wait();

    assert.equal(await receiver.reentryAttempted(), true);
    assert.equal(await receiver.creditBeforeReentry(), 0n);
    assert.equal(await receiver.reentryRejected(), true);
    assert.equal(await provider.getBalance(receiverAddress), price);
    assert.equal(await contract.credits(receiverAddress), 0n);
    assert.equal(await provider.getBalance(await contract.getAddress()), 0n);
    assert.equal((await contract.order()).status, status.cancelled);
  });
});
