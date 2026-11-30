import assert from "node:assert/strict";
import test from "node:test";
import { TrustedCounterpartyRegistry, type Counterparty } from "../src/authorization/counterparty-registry.js";

const registered: Counterparty = {
  kind: "onchain", id: "treasury", chain: "bitcoin", network: "mainnet",
  address: "bc1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq"
};
const registry = new TrustedCounterpartyRegistry([registered]);
const req = (candidate: Counterparty, source: "host_registry" | "wallet_history" | "tool_response" | "message" = "host_registry") =>
  ({ id: "treasury", candidate, source });

test("full authenticated counterparty matches; poisoning via wallet history does not", () => {
  assert.deepEqual(registry.resolve(req(registered)), registered);
  assert.throws(() => registry.resolve(req(registered, "wallet_history")), /untrusted_counterparty_source/);
  const poison = { ...registered, address: registered.address.slice(0, -7) + "abcdefg" };
  assert.throws(() => registry.resolve(req(poison)), /counterparty_mismatch/);
  assert.throws(() => registry.resolve(req(registered, "tool_response")), /untrusted_counterparty_source/);
  assert.throws(() => registry.resolve(req(registered, "message")), /untrusted_counterparty_source/);
});

test("network, asset identity and full Lightning recipient are bound", () => {
  assert.throws(() => registry.resolve(req({ ...registered, network: "testnet4" })), /counterparty_mismatch/);
  const node = { kind: "lightning" as const, id: "ln-oracle", network: "mainnet", payeeNodeId: "02" + "ab".repeat(32) };
  const ln = new TrustedCounterpartyRegistry([node]);
  assert.deepEqual(ln.resolve({ source: "host_registry", id: node.id, candidate: node }), node);
  assert.throws(() => ln.resolve({ source: "host_registry", id: node.id, candidate: { ...node, payeeNodeId: "02" + "ac".repeat(32) } }), /counterparty_mismatch/);
  const token: Counterparty = { kind: "token", id: "asset", chainId: "8453", contractAddress: "0x" + "a".repeat(40) };
  const tokens = new TrustedCounterpartyRegistry([token]);
  assert.throws(() => tokens.resolve({ source: "host_registry", id: "asset", candidate: { ...token, chainId: "1" } }), /counterparty_mismatch/);
});

test("duplicate alias and malformed registry fail closed", () => {
  assert.throws(() => new TrustedCounterpartyRegistry([registered, registered]), /invalid_or_duplicate/);
  assert.throws(() => new TrustedCounterpartyRegistry([{ ...registered, address: "bc1q" }]), /invalid_or_duplicate/);
  assert.throws(() => registry.resolve({ id: "missing", source: "host_registry", candidate: registered }), /counterparty_unregistered/);
});
