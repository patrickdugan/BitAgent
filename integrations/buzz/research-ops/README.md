# BitAgent Research Ops (BUZZ-RESEARCH-01)

A first contribution candidate for the Buzz/Goose ecosystem: a research-only persona pack plus a deterministic local preview adapter for BitAgent's existing frozen benchmark contracts. No wallet, relay credentials, funded inference, automatic publication, runtime plugin installation or training export is included.

## Upstream contract

Reviewed block/buzz at 832ff39a3cd0ee568ef76ca80148d37e056e9acd:

- [Persona pack specification](https://github.com/block/buzz/blob/832ff39a3cd0ee568ef76ca80148d37e056e9acd/crates/buzz-persona/PERSONA_PACK_SPEC.md)
- [Meadow example and desktop import limitation](https://github.com/block/buzz/blob/832ff39a3cd0ee568ef76ca80148d37e056e9acd/examples/meadow-core/README.md)
- [CLI message and auth contract](https://github.com/block/buzz/blob/832ff39a3cd0ee568ef76ca80148d37e056e9acd/crates/buzz-cli/README.md)

From the BitAgent repo root:

    buzz pack validate integrations/buzz/research-ops
    buzz pack inspect integrations/buzz/research-ops

These are the upstream validation commands, not evidence of a completed live integration. Current Buzz desktop import expects exported agent/team snapshots, not a persona-pack directory. Inspect the pack and recreate its agents in a private #bitagent-research channel manually, using a restricted ACP runtime (Goose or another supported harness) with the operator's chosen local model. No model provider is selected by this pack. Do not enable unrestricted shell, credentials, external jobs or filesystem access. Disable all-message and keyword triggers.

## Local operator preview

From apps/bitagent-launch-kernel, after npm ci:

    npx --no-install tsx --test test/buzz-research-ops.test.ts
    npx --no-install tsx scripts/preview-buzz-research.ts propose contract.json <40-hex-source-commit>
    npx --no-install tsx scripts/preview-buzz-research.ts evidence contract.json <40-hex-source-commit> receipt.json artifact.json

Use a real frozen bitagent.bench_run_contract.v1 produced by the existing experimentContract.ts validator. The preview projects only safe IDs, digests, model counts, resource caps and reported counts. It never relays raw input. It flags positive billing ceilings or wall caps over 900 seconds for extended review; every proposal requires operator approval outside this adapter. This threshold is a pilot heuristic, not enforcement or a guarantee of zero spend. The caller supplies the source revision and must check it against the actual checkout. The artifact must be a local file explicitly selected by the operator, at most 16 MiB.

The receipt is an unsigned operator-supplied JSON object with exactly these fields:

    {
      "schema": "bitagent.buzz_research_receipt.v1",
      "proposalHash": "<proposal digest from preview>",
      "contractHash": "<contract digest>",
      "sourceCommit": "<40 lowercase hex characters>",
      "split": "development",
      "verifierId": "local-verifier",
      "artifactSha256": "<sha256 of the actual artifact bytes>",
      "reportedOutcome": "pass",
      "checked": 8,
      "passed": 8
    }

The report checks bindings, exact fields, counts and the artifact byte digest. It does not establish who ran a verifier, that the artifact pertains to the run, that the claimed outcome is true, or that the held-out release was authorized. Review those locally and with independent replay. IDs must be public-safe alphanumeric identifiers; hashes and reported aggregates still require operator disclosure review. For an authorized private channel, review the entire preview before manually sending it with the documented Buzz CLI:

    buzz messages send --channel <operator-selected-uuid> --content - < reviewed-preview.md

No publishing command is invoked by the adapter. Use a Buzz-specific identity with no financial privileges; prefer desktop pairing where supported. Never reuse a Bitcoin wallet key for Buzz. Any mention/reaction/workflow approval is conversational only. BitAgent's wallet broker and deterministic host remain the only financial authority.

## First real pilot and acceptance gates

Use the existing Bitcoin DeFi Bench simulator, with one development root and a frozen local-only run contract. Compare a standard Goose agent with the same agent plus the research personas under an equal model-turn and wall budget. Keep seeds, evaluator, model revision and tooling fixed. Measure verifier-confirmed task success, total model turns/tokens, false pass claims, and duplicate dispatches; report per root. The first proof is a transcript with a proposal, a budget review, a replayed evidence artifact, an operator-reviewed publication and zero attempted financial effects. Run held-out trials only after the protocol and endpoints are frozen and an operator releases the split. This is a proposed experiment, not a completed run.

Future adapters: map BPD decisions to an external bounded scheduler; attach Bitcoin DeFi Bench/GoblinBench/Lean verifier receipts; route approved sanitized research records to DataGoblin with independent provenance and deduplication checks. Keep each effect behind a separate reviewed interface. Ask upstream maintainers about pack deployment ergonomics, safe ACP capabilities and typed evidence card presentation before proposing a Buzz core change.
