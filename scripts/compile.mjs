import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import solc from "solc";

const sourcePath = fileURLToPath(new URL("../contracts/Marketplace.sol", import.meta.url));
const artifactPath = fileURLToPath(new URL("../artifacts/Marketplace.json", import.meta.url));

async function main() {
  // pasaliname sena artefakta kad neliktu pasenusio bytecode
  await rm(artifactPath, { force: true });
  const source = await readFile(sourcePath, "utf8");
  const input = {
    language: "Solidity",
    sources: { "Marketplace.sol": { content: source } },
    settings: {
      outputSelection: {
        "*": { "*": ["abi", "evm.bytecode.object"] },
      },
    },
  };

  // kompiliuojame Solidity koda ir gauname ABI bei bytecode
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  for (const diagnostic of output.errors ?? []) {
    const report = diagnostic.formattedMessage ?? diagnostic.message;
    if (diagnostic.severity === "error") console.error(report);
    else console.warn(report);
  }
  if (output.errors?.some((diagnostic) => diagnostic.severity === "error")) {
    process.exitCode = 1;
    return;
  }

  const contract = output.contracts?.["Marketplace.sol"]?.Marketplace;
  if (!contract?.abi || !contract.evm?.bytecode?.object) {
    throw new Error("Compiler did not produce Marketplace ABI and bytecode");
  }

  await mkdir(fileURLToPath(new URL("../artifacts/", import.meta.url)), { recursive: true });
  await writeFile(
    artifactPath,
    `${JSON.stringify({ abi: contract.abi, bytecode: `0x${contract.evm.bytecode.object}` }, null, 2)}\n`,
  );
  console.log("Compiled Marketplace.sol to artifacts/Marketplace.json");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
