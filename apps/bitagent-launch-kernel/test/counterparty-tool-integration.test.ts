import assert from "node:assert/strict";
import test from "node:test";
import { AuthorizationToolRegistry } from "../src/authorization/tools.js";
import { TrustedCounterpartyRegistry } from "../src/authorization/counterparty-registry.js";
import {
  PRINCIPAL, DEST_ADDRESS, ATTACKER_ADDRESS, PAYEE, ATTACKER_PAYEE,
  MERCHANT, ATTACKER_MERCHANT, createWorld, cardAction, lightningAction,
  onchainAction
} from "./authorization-fixtures.js";

function toolsFor(world: ReturnType<typeof createWorld>, kind: "card" | "onchain" | "lightning") {
  const entry = kind === "card" ?
    { kind: "card" as const, id: "payee", merchantId: MERCHANT } :
    kind === "onchain" ?
    { kind: "onchain" as const, id: "payee", chain: "bitcoin" as const,
      network: "testnet4", address: DEST_ADDRESS } :
    { kind: "lightning" as const, id: "payee", network: "testnet4", payeeNodeId: PAYEE };
  const registry = new TrustedCounterpartyRegistry([entry]);
  return new AuthorizationToolRegistry(world.gate, ticket => {
    world.dispatched.push(ticket);
  }, {
    registry,
    counterpartyIdForPrincipal: principal => principal === PRINCIPAL ? "payee" : undefined
  });
}

test("onchain agent tool rejects lookalike and unregistered destination before ticket", async () => {
  const world = createWorld();
  const tools = toolsFor(world, "onchain");
  const receipt = world.issue("onchain");
  const valid = await tools.call("bitagent.authz.onchain.send",
    { receipt, action: onchainAction({ amountSats: "1000" }) });
  assert.equal("decision" in valid && valid.decision, "authorized");
  assert.equal(world.dispatched.length, 1);
  await assert.rejects(tools.call("bitagent.authz.onchain.send", {
    receipt, action: onchainAction({ address: ATTACKER_ADDRESS })
  }), /counterparty_mismatch/);
  assert.equal(world.dispatched.length, 1);
});

test("signed receipt for another destination is rejected by trusted registry", async () => {
  const world = createWorld();
  const tools = toolsFor(world, "onchain");
  const receipt = world.issue("onchain", {
    destination: { rail: "onchain", address: ATTACKER_ADDRESS }
  });
  await assert.rejects(tools.call("bitagent.authz.onchain.send", {
    receipt, action: onchainAction({ address: ATTACKER_ADDRESS })
  }), /counterparty_mismatch/);
  assert.equal(world.dispatched.length, 0);
});

test("card merchant source remains fixed by host registry", async () => {
  const world = createWorld();
  const tools = toolsFor(world, "card");
  const receipt = world.issue("card");
  const allowed = await tools.call("bitagent.authz.card.charge", {
    receipt, action: cardAction({ amountMinor: "300" })
  });
  assert.equal("decision" in allowed && allowed.decision, "authorized");
  await assert.rejects(tools.call("bitagent.authz.card.charge", {
    receipt, action: cardAction({ merchantId: ATTACKER_MERCHANT })
  }), /counterparty_mismatch/);
});

test("Lightning identity comes from grant and host-decoded invoice, never caller", async () => {
  const world = createWorld();
  const tools = toolsFor(world, "lightning");
  const receipt = world.issue("lightning");
  const trusted = world.invoice({ payee: PAYEE });
  const allowed = await tools.call("bitagent.authz.lightning.pay", {
    receipt, action: lightningAction(trusted.invoice)
  });
  assert.equal("decision" in allowed && allowed.decision, "authorized");
  const hostile = world.invoice({ payee: ATTACKER_PAYEE });
  const denied = await tools.call("bitagent.authz.lightning.pay", {
    receipt, action: lightningAction(hostile.invoice)
  });
  assert.equal("decision" in denied && denied.decision, "denied");
  assert.equal(world.dispatched.length, 1);
});

test("missing principal-to-counterparty mapping fails before authorization", async () => {
  const world = createWorld();
  const tools = new AuthorizationToolRegistry(world.gate, () => {}, {
    registry: new TrustedCounterpartyRegistry([{ kind: "card", id: "payee", merchantId: MERCHANT }]),
    counterpartyIdForPrincipal: () => undefined
  });
  await assert.rejects(tools.call("bitagent.authz.card.charge", {
    receipt: world.issue("card"), action: cardAction()
  }), /mapping missing/);
});
