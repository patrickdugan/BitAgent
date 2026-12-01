import { open } from "node:fs/promises";
import { createBuzzEvidenceCard, createBuzzResearchProposal, MAX_ARTIFACT_BYTES, renderBuzzResearchCard } from "../src/bench/buzzResearchOps.js";

// Local operator-only preview. No subprocesses, network calls, persistence or publishing.
async function readBounded(path: string, cap: number) {
  const handle = await open(path, "r");
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > cap) throw new Error("invalid input file");
    const buffer = Buffer.alloc(cap + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset > cap) throw new Error("input too large");
    return buffer.subarray(0, offset);
  } finally {
    await handle.close();
  }
}
const json = async (path: string) => JSON.parse((await readBounded(path, 1024 * 1024)).toString("utf8"));
async function main() {
  const [mode, contractPath, revision, receiptPath, artifactPath] = process.argv.slice(2);
  if (mode === "propose" && process.argv.length === 5 && contractPath && revision) {
    process.stdout.write(renderBuzzResearchCard(createBuzzResearchProposal(await json(contractPath), revision)));
  } else if (mode === "evidence" && process.argv.length === 7 && contractPath && revision && receiptPath && artifactPath) {
    process.stdout.write(renderBuzzResearchCard(createBuzzEvidenceCard(await json(contractPath), revision,
      await json(receiptPath), await readBounded(artifactPath, MAX_ARTIFACT_BYTES))));
  } else {
    throw new Error("usage: preview-buzz-research.ts propose CONTRACT REV | evidence CONTRACT REV RECEIPT ARTIFACT");
  }
}
main().catch(() => { console.error("Research preview rejected; check usage, input schema, bindings and file limits."); process.exitCode = 1; });
