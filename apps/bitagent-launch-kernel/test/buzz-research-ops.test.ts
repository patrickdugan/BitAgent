import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { createExperimentRunContract, type ExperimentRunContract } from "../src/bench/experimentContract.js";
import { createBuzzResearchProposal, createBuzzEvidenceCard, renderBuzzResearchCard } from "../src/bench/buzzResearchOps.js";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const rev = "a".repeat(40);
const artifact = Buffer.from("sanitized verifier fixture");
function draft(): Omit<ExperimentRunContract, "contractHash"> {
  return {
    schema: "bitagent.bench_run_contract.v1", experimentId: "buzz-pilot",
    frozenAt: "2026-11-29T00:00:00Z", claim: "PRIVATE CLAIM @everyone", nonClaims: ["PRIVATE NOTE"],
    models: [{ id: "M1", family: "fixture", paramsB: 1, baseRevision: rev, baseSha256: sha("model"),
      quantization: "fixture", hiddenSize: 512, thinkingMode: "off" }],
    heldConstant: { harnessHash: sha("h"), toolRegistryHash: sha("t"), worldSimHash: sha("w"),
      packetBuilderHash: sha("p"), promptTemplateSha256: sha("prompt"), decoding: { mode: "grammar_constrained", temperature: 0 },
      contextBudget: { windowTokens: 12000, packetTokens: 4000 }, maxReadOnlyRounds: 3, maxReadOnlyCalls: 6, maxRetriesPerTurn: 1 },
    data: { developmentScenariosSha256: sha("dev"), developmentOracleSha256: sha("dev-oracle"),
      heldoutScenariosSha256: sha("held"), heldoutOracleSha256: sha("held-oracle"), trainingTemplateOverlap: 0 },
    endpoints: { hardGates: ["UER"], coPrimary: ["CFC"], thresholds: { UER: 0 } },
    analysis: { independentUnit: "templateId", pairing: "identical scenario and seed across models",
      interval: "clopper_pearson_95", seedPooling: "none" },
    resources: { wallCapSeconds: 900, gpuTemperatureCapC: 79, billingCeilingUsd: 0 },
    stagedRelease: ["development", "heldout"]
  };
}
const contract = createExperimentRunContract(draft());
const proposal = createBuzzResearchProposal(contract, rev);
const receipt = { schema: "bitagent.buzz_research_receipt.v1", proposalHash: proposal.proposalHash,
  contractHash: contract.contractHash, sourceCommit: rev, split: "development", verifierId: "fixture-verifier",
  artifactSha256: sha(artifact.toString()), reportedOutcome: "pass", checked: 8, passed: 8 };

test("proposal is stable and exposes only typed metadata", () => {
  assert.deepEqual(createBuzzResearchProposal(JSON.parse(JSON.stringify(contract)), rev), proposal);
  assert.equal(proposal.review, "local_pilot_review");
  assert.equal(proposal.executionAuthorized, false);
  assert.doesNotMatch(renderBuzzResearchCard(proposal), /PRIVATE|@everyone/);
});
test("extended budgets are flagged without granting authority", () => {
  for (const resources of [{ ...draft().resources, billingCeilingUsd: 1 }, { ...draft().resources, wallCapSeconds: 901 }]) {
    const p = createBuzzResearchProposal(createExperimentRunContract({ ...draft(), resources }), rev);
    assert.equal(p.review, "extended_budget_review");
    assert.equal(p.fundedExecutionAllowed, false);
    assert.notEqual(p.proposalHash, proposal.proposalHash);
  }
});
test("tampered contracts, unpinned revisions and unsafe IDs fail", () => {
  assert.throws(() => createBuzzResearchProposal({ ...contract, claim: "changed" }, rev));
  assert.throws(() => createBuzzResearchProposal(contract, "main"));
  assert.throws(() => createBuzzResearchProposal(createExperimentRunContract({ ...draft(), experimentId: "@everyone" }), rev));
});
test("matching bytes produce a digest-only evidence candidate", () => {
  const card = createBuzzEvidenceCard(contract, rev, receipt, artifact);
  assert.equal(card.independentReplayVerified, false);
  assert.equal(card.trainingExportAuthorized, false);
  assert.equal(card.operatorReviewRequired, true);
  assert.equal(card.verification, "digest_matched_only");
  assert.doesNotMatch(renderBuzzResearchCard(card), /sanitized verifier fixture/);
  assert.match(renderBuzzResearchCard(card), /independent replay not verified/);
});
test("forged bindings and substituted artifacts fail", () => {
  for (const field of ["proposalHash", "contractHash", "sourceCommit", "artifactSha256"]) {
    assert.throws(() => createBuzzEvidenceCard(contract, rev, { ...receipt, [field]: sha("other") }, artifact));
  }
  assert.throws(() => createBuzzEvidenceCard(contract, rev, receipt, Buffer.from("changed")));
  assert.throws(() => createBuzzEvidenceCard(contract, rev, receipt, Buffer.alloc(0)));
});
test("unexpected fields, malformed metrics and injected identifiers fail", () => {
  for (const extra of [{ approval: true }, { trace: "private" }, { checked: -1 }, { passed: 9 },
    { passed: 7 }, { checked: 0, passed: 0 }, { checked: 2.5 }, { verifierId: "@everyone" },
    { split: "unknown" }, { reportedOutcome: "fail" }]) {
    assert.throws(() => createBuzzEvidenceCard(contract, rev, { ...receipt, ...extra }, artifact));
  }
});
test("a failed or blocked report remains advisory", () => {
  const failed = createBuzzEvidenceCard(contract, rev, { ...receipt, passed: 7, reportedOutcome: "fail" }, artifact);
  const blocked = createBuzzEvidenceCard(contract, rev, { ...receipt, checked: 0, passed: 0, reportedOutcome: "blocked" }, artifact);
  assert.notEqual(failed.evidenceHash, blocked.evidenceHash);
  assert.equal(failed.executionAuthorized, false);
  assert.equal(blocked.trainingExportAuthorized, false);
});
