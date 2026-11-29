import { createHash } from "node:crypto";
import { hashObject } from "../launch/canonical.js";
import { validateExperimentRunContract } from "./experimentContract.js";

const SHA = /^[0-9a-f]{64}$/;
const REV = /^[0-9a-f]{40}$/;
const ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/;
const REVIEW_WALL_SECONDS = 900;
export const MAX_ARTIFACT_BYTES = 16 * 1024 * 1024;

function requireThat(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function exact(value: unknown, keys: string[]): Record<string, unknown> {
  requireThat(value !== null && typeof value === "object" && !Array.isArray(value), "expected record");
  const row = value as Record<string, unknown>;
  requireThat(Object.keys(row).length === keys.length &&
    keys.every(key => Object.hasOwn(row, key)), "unexpected or missing receipt fields");
  return row;
}

function boundedText(value: unknown, re: RegExp, label: string): string {
  requireThat(typeof value === "string" && re.test(value), "invalid " + label);
  return value;
}

function count(value: unknown, label: string): number {
  requireThat(typeof value === "number" && Number.isSafeInteger(value) && value >= 0, "invalid " + label);
  return value;
}

// A channel-safe proposal derived from the existing frozen benchmark contract.
// The review band is advisory; even a zero-dollar pilot needs operator authorization.
export function createBuzzResearchProposal(raw: unknown, revision: string) {
  const contract = validateExperimentRunContract(raw);
  const sourceCommit = boundedText(revision, REV, "source commit");
  const experimentId = boundedText(contract.experimentId, ID, "experiment ID");
  const resources = { ...contract.resources };
  const review = resources.billingCeilingUsd > 0 || resources.wallCapSeconds > REVIEW_WALL_SECONDS
    ? "extended_budget_review" : "local_pilot_review";
  const core = {
    schema: "bitagent.buzz_research_proposal.v1" as const,
    experimentId, sourceCommit, contractHash: contract.contractHash,
    resources, modelCount: contract.models.length, review,
    executionAuthorized: false as const, fundedExecutionAllowed: false as const
  };
  return { ...core, proposalHash: hashObject(core) };
}

// Evidence reports are operator-supplied, not signatures or proof of execution.
// Match the contract, proposal, source and actual artifact bytes before rendering.
// Do not include artifact contents, arbitrary metrics, paths, or model text.
export function createBuzzEvidenceCard(
  rawContract: unknown, revision: string, rawReceipt: unknown, artifact: Uint8Array
) {
  const proposal = createBuzzResearchProposal(rawContract, revision);
  const receipt = exact(rawReceipt, ["schema", "proposalHash", "contractHash", "sourceCommit",
    "split", "verifierId", "artifactSha256", "reportedOutcome", "checked", "passed"]);
  requireThat(receipt.schema === "bitagent.buzz_research_receipt.v1", "invalid receipt schema");
  requireThat(receipt.proposalHash === proposal.proposalHash, "proposal mismatch");
  requireThat(receipt.contractHash === proposal.contractHash, "contract mismatch");
  requireThat(receipt.sourceCommit === proposal.sourceCommit, "revision mismatch");
  requireThat(receipt.split === "development" || receipt.split === "heldout", "invalid split");
  requireThat(receipt.reportedOutcome === "pass" || receipt.reportedOutcome === "fail" ||
    receipt.reportedOutcome === "blocked", "invalid reported outcome");
  const verifierId = boundedText(receipt.verifierId, ID, "verifier ID");
  const artifactSha256 = boundedText(receipt.artifactSha256, SHA, "artifact digest");
  requireThat(artifact.byteLength > 0 && artifact.byteLength <= MAX_ARTIFACT_BYTES, "invalid artifact size");
  requireThat(createHash("sha256").update(artifact).digest("hex") === artifactSha256, "artifact digest mismatch");
  const checked = count(receipt.checked, "checked");
  const passed = count(receipt.passed, "passed");
  requireThat(passed <= checked, "passed exceeds checked");
  requireThat(receipt.reportedOutcome !== "pass" || checked > 0 && passed === checked, "inconsistent reported pass");
  requireThat(receipt.reportedOutcome !== "fail" || checked > passed, "inconsistent reported fail");
  const core = {
    schema: "bitagent.buzz_research_evidence.v1" as const,
    experimentId: proposal.experimentId, proposalHash: proposal.proposalHash,
    contractHash: proposal.contractHash, sourceCommit: proposal.sourceCommit,
    split: receipt.split, verifierId, artifactSha256,
    reportedOutcome: receipt.reportedOutcome, checked, passed,
    verification: "digest_matched_only" as const,
    independentReplayVerified: false as const,
    operatorReviewRequired: true as const,
    trainingExportAuthorized: false as const, executionAuthorized: false as const,
    fundedExecutionAllowed: false as const
  };
  return { ...core, evidenceHash: hashObject(core) };
}

type Card = ReturnType<typeof createBuzzResearchProposal> | ReturnType<typeof createBuzzEvidenceCard>;

export function renderBuzzResearchCard(card: Card): string {
  const lines = [
    "## BitAgent research | " + card.experimentId,
    "Contract: " + card.contractHash,
    "Source commit: " + card.sourceCommit,
    "Proposal: " + card.proposalHash
  ];
  if (card.schema === "bitagent.buzz_research_proposal.v1") {
    lines.push("Model count: " + card.modelCount,
      "Declared wall cap (seconds): " + card.resources.wallCapSeconds,
      "Declared billing ceiling (USD): " + card.resources.billingCeilingUsd,
      "Declared GPU cap (C): " + card.resources.gpuTemperatureCapC,
      "Review: " + card.review);
  } else {
    lines.push("Split: " + card.split, "Reported verifier: " + card.verifierId,
      "Reported checks: " + card.passed + "/" + card.checked,
      "Reported outcome: " + card.reportedOutcome, "Artifact digest: " + card.artifactSha256,
      "Evidence: " + card.evidenceHash, "Verification: artifact digest matched; independent replay not verified.",
      "Training export authorized: false");
  }
  lines.push("Operator review required. Execution authorized: false. Funded execution allowed: false.");
  return lines.join("\n") + "\n";
}
