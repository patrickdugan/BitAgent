import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { sha256Hex } from "../src/authorization/canonical.js";
import { createHostAuthorizationTools, loadHostAuthorityPolicy, parseHostAuthorityConfig } from "../src/authorization/host-config.js";
import { PRINCIPAL, DEST_ADDRESS, MERCHANT, PAYEE, ATTACKER_MERCHANT,
  createWorld, cardAction, onchainAction, lightningAction, METER_ID } from "./authorization-fixtures.js";

function config() {
  return {
    schema: "bitagent_host_authority_v1",
    counterparties: [
      { kind: "card", id: "merchant", merchantId: MERCHANT },
      { kind: "lightning", id: "ln", network: "testnet4", payeeNodeId: PAYEE },
      { kind: "onchain", id: "btc", chain: "bitcoin", network: "testnet4", address: DEST_ADDRESS }
    ],
    bindings: [
      { principalId: PRINCIPAL, rail: "card", counterpartyId: "merchant" },
      { principalId: PRINCIPAL, rail: "lightning", counterpartyId: "ln" },
      { principalId: PRINCIPAL, rail: "onchain", counterpartyId: "btc" }
    ]
  };
}
test("strict config binds all rails and denies unknown principals", () => {
  const p = parseHostAuthorityConfig(config());
  assert.equal(p.counterpartyIdForPrincipal(PRINCIPAL, "card"), "merchant");
  assert.equal(p.counterpartyIdForPrincipal(PRINCIPAL, "onchain"), "btc");
  assert.equal(p.counterpartyIdForPrincipal("unknown", "card"), undefined);
  const bad = config(); bad.bindings.push(bad.bindings[0]);
  assert.throws(() => parseHostAuthorityConfig(bad), /duplicate principal/);
  const wrong = config(); wrong.bindings[0].counterpartyId = "btc";
  assert.throws(() => parseHostAuthorityConfig(wrong), /mismatched rail/);
  assert.throws(() => parseHostAuthorityConfig({ ...config(), untrusted: true }), /unexpected/);
});
test("startup requires an exact SHA256 pin and never falls back", () => {
  const d = mkdtempSync(join(tmpdir(), "authority-test-"));
  try {
    const path = join(d, "config.json");
    const raw = JSON.stringify(config());
    writeFileSync(path, raw);
    const env = { BITAGENT_AUTHORITY_CONFIG_PATH: path, BITAGENT_AUTHORITY_CONFIG_SHA256: sha256Hex(raw) };
    assert.equal(loadHostAuthorityPolicy(env).counterpartyIdForPrincipal(PRINCIPAL, "lightning"), "ln");
    assert.throws(() => loadHostAuthorityPolicy({}), /required/);
    assert.throws(() => loadHostAuthorityPolicy({ ...env, BITAGENT_AUTHORITY_CONFIG_PATH: "relative.json" }), /required/);
    writeFileSync(path, raw + " ");
    assert.throws(() => loadHostAuthorityPolicy(env), /SHA256 mismatch/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test("host factory checks all payment rails, including new metered charges", async () => {
  const d = mkdtempSync(join(tmpdir(), "authority-tools-"));
  try {
    const path = join(d, "config.json");
    const raw = JSON.stringify(config()); writeFileSync(path, raw);
    const env = { BITAGENT_AUTHORITY_CONFIG_PATH: path, BITAGENT_AUTHORITY_CONFIG_SHA256: sha256Hex(raw) };
    const w = createWorld();
    const tools = createHostAuthorizationTools(w.gate, ticket => { w.dispatched.push(ticket); }, env);
    const outcomes = [
      await tools.call("bitagent.authz.card.charge", { receipt: w.issue("card"), action: cardAction() }),
      await tools.call("bitagent.authz.onchain.send", { receipt: w.issue("onchain"), action: onchainAction() }),
      await tools.call("bitagent.authz.lightning.pay", { receipt: w.issue("lightning"), action: lightningAction(w.invoice().invoice) })
    ];
    assert(outcomes.every(x => "decision" in x && x.decision === "authorized"));
    assert.equal(w.dispatched.length, 3);
    const metered = w.issue("card", { usage: { kind: "metered", meterId: METER_ID },
      destination: { rail: "card", merchantId: ATTACKER_MERCHANT } });
    await assert.rejects(tools.call("bitagent.authz.meter.submit", { receipt: metered, event: w.meterEvent(metered) }), /counterparty_mismatch/);
    assert.equal(w.dispatched.length, 3);
    const permitted = w.issue("card", { usage: { kind: "metered", meterId: METER_ID } });
    const charged = await tools.call("bitagent.authz.meter.submit", { receipt: permitted, event: w.meterEvent(permitted) });
    assert.equal("status" in charged && charged.status, "charged");
  } finally { rmSync(d, { recursive: true, force: true }); }
});
