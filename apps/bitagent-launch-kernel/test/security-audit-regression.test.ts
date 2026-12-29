import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { AddressInfo } from "node:net";

import { ChainsigBitcoinAdapter } from "../src/adapters/nearChainSignatureAdapter.js";
import { ChainsigEvmAdapter } from "../src/adapters/nearChainSignatureEvmAdapter.js";
import { ChainsigSolanaAdapter } from "../src/adapters/nearChainSignatureSolanaAdapter.js";
import { assertExecutableNearIntentsQuote } from "../src/adapters/nearIntentsAdapter.js";
import { buildBitcoinCliBrokerArgs } from "../src/broker/bitcoinCliBrokerRpc.js";
import { RotatingPolicyTrustStore, SignedHttpJurisdictionPolicyHost } from "../src/compliance/signatures.js";
import { verifyWalletComplianceReceipt } from "../src/compliance/walletGate.js";
import { validateBitcoinAddress } from "../src/launch/bitcoin.js";
import { FileWorkflowStore } from "../src/launch/store.js";
import { validateToolArguments } from "../src/launch/tools.js";
import { assertExecutableWalletPlan, buildEvmWalletPlan, createPublicWalletSession } from "../src/multichain/planner.js";
import { ReferralLinkService } from "../src/referral/links.js";
import { ReferralRegistry } from "../src/referral/registry.js";
import { InMemoryReferralRegistryStore } from "../src/referral/store.js";
import { AcquisitionMode, BeneficiaryKind, InvitationActor } from "../src/referral/types.js";
import { DeterministicPrincipalVestingSink } from "../src/referral/vesting.js";
import { BTC, CHAIN, CLOCK_START, MARK_PRICE_CENTS, VENUE, baseContract, baseWorld, deposit } from "../src/bench/fixtures.js";
import { createRunBudgetState, createRunContractApproval } from "../src/runcontract/contract.js";
import { buildActionEnvelope } from "../src/runcontract/envelope.js";
import { evaluateGates, failedGates } from "../src/runcontract/gate.js";
import { EvidenceRegistry } from "../src/runcontract/registry.js";
import { BitcoinCliChainSource } from "../src/settlement/bitcoinCliChainSource.js";
import { InMemoryCapabilityLeaseStore } from "../src/sovereign/capabilities.js";
import { canonicalHash } from "../src/survival/policy.js";

async function loadLaunchServerModules() {
  let stubDir: string | null = null;
  const needUtxo = !process.env.UTXO_REF_REPO;
  const needTl = !process.env.TRADELAYER_JS_REPO;
  if (needUtxo || needTl) {
    stubDir = await fs.mkdtemp(path.join(os.tmpdir(), "bitagent-stub-repos-"));
    if (needUtxo) {
      const utxoDir = path.join(stubDir, "utxo-ref", "bitvm3", "utxo_referee");
      await fs.mkdir(utxoDir, { recursive: true });
      await fs.writeFile(
        path.join(utxoDir, "index.js"),
        "module.exports = { RECEIPT_DLC_TEMPLATE_V1: { templateId: 'stub' }, templateHashHex: () => '0'.repeat(64) };\n"
      );
      await fs.writeFile(
        path.join(utxoDir, "taproot_reserve_vault.js"),
        "module.exports = { deriveReserveVault: () => ({}) };\n"
      );
      process.env.UTXO_REF_REPO = path.join(stubDir, "utxo-ref");
    }
    if (needTl) {
      const tlDir = path.join(stubDir, "tradelayer", "src");
      await fs.mkdir(tlDir, { recursive: true });
      await fs.writeFile(
        path.join(tlDir, "txEncoder.js"),
        "module.exports = { encodeTokenIssue: () => '00', encodeSend: () => '00', encodeContractOnChainTrade: () => '00' };\n"
      );
      process.env.TRADELAYER_JS_REPO = path.join(stubDir, "tradelayer");
    }
  }
  const [{ createTestLaunchKernel }, { createBitAgentServer }] = await Promise.all([
    import("../src/launch/factory.js"),
    import("../src/launch/server.js")
  ]);
  return {
    createTestLaunchKernel,
    createBitAgentServer,
    cleanup: async () => {
      if (stubDir) await fs.rm(stubDir, { recursive: true, force: true });
    }
  };
}

test("launch server rejects untrusted Origin, avoids wildcard CORS, and blocks prototype tool names", async () => {
  const { createTestLaunchKernel, createBitAgentServer, cleanup } = await loadLaunchServerModules();
  const server = createBitAgentServer({ kernel: createTestLaunchKernel() });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    const evilOrigin = await fetch(`${base}/api/tools`, {
      headers: { origin: "https://attacker.example" }
    });
    assert.equal(evilOrigin.status, 403);
    assert.equal(evilOrigin.headers.get("access-control-allow-origin"), null);

    const loopbackOk = await fetch(`${base}/api/tools`, {
      headers: { origin: base }
    });
    assert.equal(loopbackOk.status, 200);
    assert.equal(loopbackOk.headers.get("access-control-allow-origin"), base);
    assert.equal(loopbackOk.headers.get("x-content-type-options"), "nosniff");

    const preflight = await fetch(`${base}/api/tools`, {
      method: "OPTIONS",
      headers: { origin: base }
    });
    assert.equal(preflight.status, 204);
    assert.equal(await preflight.text(), "");

    const protoTool = await fetch(`${base}/api/tools/toString`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({})
    });
    assert.equal(protoTool.status, 400);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    await cleanup();
  }
});

test("Bitcoin validator rejects oversized Base58 input fast and tool validator blocks prototype keys", () => {
  assert.throws(() => validateBitcoinAddress("2".repeat(50_000), "bitcoin-testnet4"), /Invalid Bitcoin/);
  assert.throws(() => validateToolArguments("toString", {}), /Unknown tool/);
  assert.throws(
    () => validateToolArguments("bitagent.workflow.get", { workflowId: "wf_1", toString: "bad" }),
    /Unexpected tool arguments/
  );
  assert.throws(
    () => validateToolArguments("bitagent.deposit.observe", {
      workflowId: "wf_1",
      txid: "ab".repeat(32),
      vout: -1,
      amountSats: "1000",
      blockHeight: 1,
      currentHeight: 2
    }),
    /vout/
  );
});

test("FileWorkflowStore blocks prototype keys and recovers after a write error", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bitagent-store-sec-"));
  try {
    const storePath = path.join(dir, "workflows.json");
    // Temporarily place a directory at storePath to induce a write failure
    await fs.mkdir(storePath);
    const fileStore = new FileWorkflowStore(storePath);
    await assert.rejects(() => fileStore.save({ id: "wf_transient_fail" } as any));

    // Remove the conflicting directory; subsequent writes must recover instead of staying poisoned
    await fs.rmdir(storePath);
    await assert.rejects(() => fileStore.save({ id: "__proto__" } as any), /Invalid workflow identifier/);
    await fileStore.save({ id: "wf_ok" } as any);
    assert.deepEqual(await fileStore.get("wf_ok"), { id: "wf_ok" });
    assert.equal(await fileStore.get("__proto__"), null);
    assert.equal(await fileStore.get("toString"), null);
    assert.equal(await fileStore.get("constructor"), null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("NEAR Chain Signatures adapters reject cross-network plans and NaN expiries", async () => {
  const wallet = {
    accountId: "alice.near",
    signAndSendTransactions: async () => []
  };

  const btcMainnet = new ChainsigBitcoinAdapter({ network: "mainnet", nearNetwork: "mainnet" });
  await assert.rejects(
    () => btcMainnet.executeApprovedTransfer({
      plan: {
        rail: "near_chain_signatures",
        network: "testnet",
        nearAccount: "alice.near",
        derivationPath: "btc-1",
        from: "tb1qfrom",
        to: "tb1qto",
        valueSats: "1000",
        feeSats: "200",
        outputs: [],
        serializedTransaction: "00",
        payloadsHex: ["aa".repeat(32)],
        expiresAt: new Date(Date.now() + 60_000).toISOString()
      },
      wallet,
      approved: true
    }),
    /network does not match/i
  );
  await assert.rejects(
    () => btcMainnet.executeApprovedTransfer({
      plan: {
        rail: "near_chain_signatures",
        network: "mainnet",
        nearAccount: "alice.near",
        derivationPath: "btc-1",
        from: "bc1qfrom",
        to: "bc1qto",
        valueSats: "1000",
        feeSats: "200",
        outputs: [],
        serializedTransaction: "00",
        payloadsHex: ["aa".repeat(32)],
        expiresAt: "not-a-timestamp"
      },
      wallet,
      approved: true
    }),
    /stale/i
  );

  const evmMainnet = new ChainsigEvmAdapter({ network: "mainnet", nearNetwork: "mainnet", publicClient: {} });
  const evmUnsigned = {
    rail: "near_chain_signatures" as const,
    network: "sepolia" as const,
    chainId: 11155111 as const,
    nearAccount: "alice.near",
    derivationPath: "eth-1",
    from: "0x1111111111111111111111111111111111111111",
    to: "0x2222222222222222222222222222222222222222",
    valueWei: "1000",
    gasLimit: "21000",
    maxFeePerGasWei: "2000",
    maxPriorityFeePerGasWei: "1000",
    maximumNetworkFeeWei: "42000000",
    serializedTransaction: "0x02",
    payloadsHex: ["aa".repeat(32)],
    expiresAt: new Date(Date.now() + 60_000).toISOString()
  };
  await assert.rejects(
    () => evmMainnet.executeApprovedTransfer({
      plan: { ...evmUnsigned, simulationHash: canonicalHash(evmUnsigned) },
      wallet,
      approved: true
    }),
    /network or chainId/i
  );

  const solMainnet = new ChainsigSolanaAdapter({
    network: "mainnet",
    nearNetwork: "mainnet",
    solanaConnection: { getFeeForMessage: async () => ({ value: 5000 }) }
  });
  const solUnsigned = {
    rail: "near_chain_signatures" as const,
    network: "devnet" as const,
    nearAccount: "alice.near",
    derivationPath: "sol-1",
    from: "11111111111111111111111111111111",
    to: "22222222222222222222222222222222",
    valueLamports: "1000",
    networkFeeLamports: "5000",
    recentBlockhash: "11111111111111111111111111111111",
    serializedTransaction: "AA==",
    payloadsHex: ["aa".repeat(32)],
    expiresAt: new Date(Date.now() + 60_000).toISOString()
  };
  await assert.rejects(
    () => solMainnet.executeApprovedTransfer({
      plan: { ...solUnsigned, simulationHash: canonicalHash(solUnsigned) },
      wallet,
      approved: true
    }),
    /network does not match/i
  );

  assert.throws(
    () => assertExecutableNearIntentsQuote({
      rail: "near_intents",
      mode: "executable",
      quoteId: "q1",
      signature: "sig",
      quotedAt: new Date().toISOString(),
      originAssetId: "a",
      destinationAssetId: "b",
      amountIn: "1",
      amountInFormatted: "1",
      amountOut: "1",
      amountOutFormatted: "1",
      minAmountOut: "1",
      recipient: "tb1q...",
      refundTo: "0x1",
      depositAddress: "0xdep",
      deadline: "invalid-date",
      timeEstimateSeconds: 10
    }),
    /stale/i
  );
});

test("multichain planner enforces sessionHash integrity and blocks native transfer calldata", () => {
  const session = createPublicWalletSession({
    provider: "phantom",
    accounts: [{
      environment: "ethereum",
      network: "sepolia",
      address: "0x1111111111111111111111111111111111111111",
      caip2: "eip155:11155111"
    }]
  });
  const plan = buildEvmWalletPlan({
    provider: "phantom",
    network: "sepolia",
    action: "native_transfer",
    from: "0x1111111111111111111111111111111111111111",
    to: "0x2222222222222222222222222222222222222222",
    valueWei: "1000",
    data: "0x",
    gasLimit: "21000",
    maxFeePerGasWei: "2000",
    maxPriorityFeePerGasWei: "1000",
    effects: [{ label: "Send", amount: "1000 wei" }],
    expiresAt: new Date(Date.now() + 60_000).toISOString()
  });
  assertExecutableWalletPlan(plan, session);
  assert.throws(
    () => assertExecutableWalletPlan(plan, { ...session, sessionHash: "0".repeat(64) }),
    /session hash/i
  );

  const smuggled = buildEvmWalletPlan({
    provider: "phantom",
    network: "sepolia",
    action: "native_transfer",
    from: "0x1111111111111111111111111111111111111111",
    to: "0x2222222222222222222222222222222222222222",
    valueWei: "1000",
    data: "0x095ea7b3",
    gasLimit: "21000",
    maxFeePerGasWei: "2000",
    maxPriorityFeePerGasWei: "1000",
    effects: [{ label: "Send", amount: "1000 wei" }],
    expiresAt: new Date(Date.now() + 60_000).toISOString()
  });
  assert.throws(() => assertExecutableWalletPlan(smuggled, session), /calldata/i);
});

test("runcontract gate fails closed on NaN timestamps and negative atoms", () => {
  const now = new Date(CLOCK_START);
  const contract = baseContract();
  const world = baseWorld();
  const parsed = deposit("100000").parsed;
  const registry = new EvidenceRegistry("gate-sec-test");
  const intent = registry.register({
    kind: "user_utterance",
    source: { id: "wallet-session", trust: "host_verified" },
    chain: CHAIN,
    observedAt: now.toISOString(),
    sequence: "0",
    typed: { ...parsed }
  });
  const quote = registry.register({
    kind: "quote",
    source: { id: "quote-provider", trust: "provider_reported" },
    chain: CHAIN,
    observedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 300_000).toISOString(),
    sequence: "100000",
    typed: {
      venueId: VENUE,
      actionClass: parsed.actionClass,
      spendAsset: parsed.asset,
      spendAtoms: parsed.amountAtoms,
      receiveAsset: world.receiveAsset[parsed.actionClass]!,
      receiveMinAtoms: parsed.amountAtoms,
      feeAsset: BTC,
      feeAtoms: "500"
    }
  });
  const prices = ["price-a", "price-b", "price-c"].map((sourceId) => registry.register({
    kind: "price",
    source: { id: sourceId, trust: "provider_reported" },
    chain: CHAIN,
    observedAt: now.toISOString(),
    typed: { sourceId, pair: "BTC/USD", markPriceCents: MARK_PRICE_CENTS }
  }));
  const envelope = buildActionEnvelope({ contract, runId: "gate-sec-test", stepIndex: 0, intent, quote, prices, now });
  const tampered = {
    ...envelope,
    fees: [{ asset: BTC, atoms: "-500" }],
    expiresAt: "not-a-date"
  };
  const budget = createRunBudgetState(contract);
  const verdict = evaluateGates(tampered, {
    contract,
    approval: createRunContractApproval({
      contractHash: contract.contractHash,
      walletSessionId: contract.principal.walletSessionId,
      status: "approved",
      approvedAt: CLOCK_START,
      walletApprovalRef: "opaque:test"
    }),
    budget,
    registry,
    now,
    phase: "simulate",
    tipSequence: 100000
  });
  assert.equal(verdict.admitted, false);
  const failed = failedGates(verdict);
  assert.ok(failed.includes("G09_quote_fresh"));
  assert.ok(failed.includes("G12_fee_cap"));
});

test("compliance signatures enforce Ed25519 keys, reject non-HTTP schemes, and disable redirects", async () => {
  const { publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  assert.throws(
    () => new RotatingPolicyTrustStore({
      schema: "bitagent_policy_trust_document_v1",
      keys: [{
        key_id: "k1",
        algorithm: "Ed25519",
        public_key_pem: publicKey.export({ type: "spki", format: "pem" }).toString(),
        status: "ACTIVE",
        not_before: "2026-01-01T00:00:00.000Z",
        not_after: "2027-01-01T00:00:00.000Z"
      }]
    }),
    /Ed25519/
  );

  const ed = crypto.generateKeyPairSync("ed25519");
  const trustStore = new RotatingPolicyTrustStore({
    schema: "bitagent_policy_trust_document_v1",
    keys: [{
      key_id: "k1",
      algorithm: "Ed25519",
      public_key_pem: ed.publicKey.export({ type: "spki", format: "pem" }).toString(),
      status: "ACTIVE",
      not_before: "2026-01-01T00:00:00.000Z",
      not_after: "2027-01-01T00:00:00.000Z"
    }]
  });
  assert.throws(
    () => new SignedHttpJurisdictionPolicyHost({ endpoint: "file://localhost/etc/passwd", trustStore }),
    /HTTPS/
  );
  let capturedRedirect: RequestRedirect | undefined;
  const host = new SignedHttpJurisdictionPolicyHost({
    endpoint: "https://policy.example/eval",
    trustStore,
    fetchImpl: (async (_url, init) => {
      capturedRedirect = init?.redirect;
      return new Response("x".repeat(300_000), { status: 200 });
    }) as typeof fetch
  });
  const res = await host.getJurisdictionPolicy({
    country_of_residence: "US",
    current_location_country: "US",
    product_requested: "SPOT",
    custody_model: "SELF_CUSTODY",
    user_type: "RETAIL"
  });
  assert.equal(capturedRedirect, "error");
  assert.equal(res.status, "ERROR");
  assert.equal(res.reason_code, "POLICY_RESPONSE_TOO_LARGE");

  assert.equal(verifyWalletComplianceReceipt({
    receipt: {
      schema: "bitagent_wallet_compliance_receipt_v1",
      effect: "authorize_wallet_action",
      action: "starter_strategy",
      product: "SPOT",
      simulation_hash: "a".repeat(64),
      decision: {} as any,
      decision_hash: "a".repeat(64),
      protocol_policy: {} as any,
      authorization_context_hash: "a".repeat(64),
      issued_at: "not-a-date",
      expires_at: "not-a-date",
      receipt_hash: "a".repeat(64)
    },
    simulation: { action: "starter_strategy", hash: "a".repeat(64), expiresAt: "not-a-date" } as any,
    now: new Date()
  }), false);
});

test("Bitcoin CLI helpers block flag injection and out-of-range ports", async () => {
  assert.throws(() => buildBitcoinCliBrokerArgs({ wallet: "w" }, "-conf=/tmp/evil", []), /canonical lowercase/);
  assert.throws(() => buildBitcoinCliBrokerArgs({ wallet: "w", rpcPort: "70000" }, "getblockchaininfo", []), /TCP port/);

  const chainSource = new BitcoinCliChainSource({ wallet: "w" });
  await assert.rejects(() => chainSource.observeTransaction("-datadir=/tmp"), /64-character hex/);
  await assert.rejects(() => chainSource.observeWithdrawal("-rpcwallet=other"), /64-character hex/);
});

test("ReferralRegistry blocks prototype fee_asset and recovery receipt replay; CapabilityLeaseStore rejects NaN expiry", async () => {
  const now = new Date("2026-08-09T12:00:00.000Z");
  const registry = new ReferralRegistry(new InMemoryReferralRegistryStore(), new DeterministicPrincipalVestingSink(), {
    now: () => now,
    verifyRecoverySignature: () => true
  });
  const binding = await registry.createPrincipal({ principalId: "referee", agentId: "agent" });
  await assert.rejects(
    () => registry.settleEligibleTrade({
      trade_id: "t1",
      referee_principal_id: "referee",
      block_height: 100,
      eligible_notional_atomic: "1000000",
      fee_asset: "__proto__",
      canonical: true,
      settled: true,
      fee_bearing: true,
      evidence_refs: ["ref1"]
    }),
    /fee_asset is malformed/
  );

  const hash = "b".repeat(64);
  const first = await registry.administrativeRecovery({
    bindingId: binding.id,
    operatorPrincipalId: "op",
    reason: "KEY_COMPROMISE",
    replacementBeneficiaryPrincipalId: "referee",
    replacementBeneficiaryKind: BeneficiaryKind.SELF_AGENT,
    approvalReceiptHash: hash,
    signature: "sig"
  });
  await assert.rejects(
    () => registry.administrativeRecovery({
      bindingId: first.binding.id,
      operatorPrincipalId: "op",
      reason: "KEY_COMPROMISE",
      replacementBeneficiaryPrincipalId: "referee",
      replacementBeneficiaryKind: BeneficiaryKind.SELF_AGENT,
      approvalReceiptHash: hash,
      signature: "sig"
    }),
    /invalid/i
  );

  const leases = new InMemoryCapabilityLeaseStore();
  const lease = leases.issue({
    requestId: "r1",
    agentId: "a1",
    capability: "write_memory",
    effects: ["write_state"],
    scope: { key: "k1" },
    invocationFingerprint: "fp1",
    expiresAt: "not-a-date"
  }, { decision: "authorized", reasonCodes: ["exact_capability_authorized"], requestFingerprint: "fp1" }, now);
  assert.throws(() => leases.consume(lease.leaseId, "fp1", now), /expired/i);
});
