import { AuthorizationError, readObject, requireKeys } from "./canonical.js";
import type { AuthorizationGate } from "./gate.js";
import { parseReceipt } from "./receipt.js";
import { parsePaymentAction } from "./requests.js";
import { TrustedCounterpartyRegistry, type Counterparty } from "./counterparty-registry.js";
import { normalizeOnchainAddress } from "./rails.js";
import type { AuthorizationDecision, AuthorizationReceipt, MeterChargeResult, Rail, ReceiptStatus, SettlementResult } from "./types.js";

type ToolSchema = {
  type: "object";
  additionalProperties: false;
  required: string[];
  properties: Record<string, Record<string, unknown>>;
};

const objectField = { type: "object" };

/**
 * The only payment surface an agent tool gets. Claiming, failing or cancelling an attempt,
 * recording broadcasts, closing card captures, revoking a receipt and reading executor tickets
 * are host operations and are absent here.
 */
export const authorizationToolSchemas: Record<string, ToolSchema> = {
  "bitagent.authz.inspect": {
    type: "object",
    additionalProperties: false,
    required: ["receipt"],
    properties: { receipt: objectField }
  },
  "bitagent.authz.card.charge": {
    type: "object",
    additionalProperties: false,
    required: ["receipt", "action"],
    properties: { receipt: objectField, action: objectField }
  },
  "bitagent.authz.lightning.pay": {
    type: "object",
    additionalProperties: false,
    required: ["receipt", "action"],
    properties: { receipt: objectField, action: objectField }
  },
  "bitagent.authz.onchain.send": {
    type: "object",
    additionalProperties: false,
    required: ["receipt", "action"],
    properties: { receipt: objectField, action: objectField }
  },
  "bitagent.authz.settlement.submit": {
    type: "object",
    additionalProperties: false,
    required: ["attemptId", "evidence"],
    properties: { attemptId: { type: "string", maxLength: 64 }, evidence: objectField }
  },
  "bitagent.authz.meter.submit": {
    type: "object",
    additionalProperties: false,
    required: ["receipt", "event"],
    properties: { receipt: objectField, event: objectField }
  }
};

const PAYMENT_TOOLS: Record<string, "card" | "lightning" | "onchain"> = {
  "bitagent.authz.card.charge": "card",
  "bitagent.authz.lightning.pay": "lightning",
  "bitagent.authz.onchain.send": "onchain"
};

export type AgentVisibleDecision = Omit<AuthorizationDecision, "ticket">;
export type AuthorizationToolResult = AgentVisibleDecision | SettlementResult | MeterChargeResult | ReceiptStatus;

/** Host hook that receives executor tickets for newly authorized attempts. */
export type TicketDispatch = (ticket: string, decision: AgentVisibleDecision) => void | Promise<void>;

export type TrustedCounterpartyPolicy = {
  /** Immutable host-configured destination registry. Never sourced from agent messages. */
  registry: TrustedCounterpartyRegistry;
  /** Host-owned principal-to-counterparty mapping. */
  counterpartyIdForPrincipal: (principalId: string, rail: Rail) => string | undefined;
};

export class AuthorizationToolRegistry {
  constructor(
    private readonly gate: AuthorizationGate,
    private readonly dispatch: TicketDispatch,
    private readonly trustedCounterparty?: TrustedCounterpartyPolicy
  ) {}

  private checkGrantCounterparty(receipt: AuthorizationReceipt): Counterparty | undefined {
    const policy = this.trustedCounterparty;
    if (!policy) return undefined;
    const grant = receipt.grant;
    const id = policy.counterpartyIdForPrincipal(grant.principal.id, grant.destination.rail);
    if (!id) throw new AuthorizationError("invalid_arguments", "principal counterparty mapping missing");
    let original: Counterparty;
    switch (grant.destination.rail) {
      case "card":
        original = { kind: "card", id, merchantId: grant.destination.merchantId };
        break;
      case "lightning":
        if (grant.instrument.rail !== "lightning")
          throw new AuthorizationError("invalid_arguments", "rail mismatch");
        original = { kind: "lightning", id, network: grant.instrument.network,
                     payeeNodeId: grant.destination.payeeNodeId };
        break;
      case "onchain":
        if (grant.instrument.rail !== "onchain")
          throw new AuthorizationError("invalid_arguments", "rail mismatch");
        original = { kind: "onchain", id, chain: grant.instrument.chain,
                     network: grant.instrument.network, address: grant.destination.address };
        break;
    }
    return policy.registry.resolve({ source: "host_registry", id, candidate: original });
  }

  private checkCounterparty(receiptInput: unknown, actionInput: unknown): void {
    if (!this.trustedCounterparty) return;
    const receipt = parseReceipt(receiptInput);
    const action = parsePaymentAction(actionInput);
    const known = this.checkGrantCounterparty(receipt)!;
    let requested: Counterparty;
    switch (action.rail) {
      case "card":
        if (known.kind !== "card") throw new AuthorizationError("invalid_arguments", "rail mismatch");
        requested = { ...known, merchantId: action.merchantId };
        break;
      case "lightning":
        if (known.kind !== "lightning") throw new AuthorizationError("invalid_arguments", "rail mismatch");
        // The existing gate validates the host-decoded, signed invoice.
        requested = known;
        break;
      case "onchain":
        if (known.kind !== "onchain" || receipt.grant.instrument.rail !== "onchain")
          throw new AuthorizationError("invalid_arguments", "rail mismatch");
        requested = { ...known, address: normalizeOnchainAddress(
          receipt.grant.instrument.chain, receipt.grant.instrument.network, action.address, "invalid_arguments"
        ) };
        break;
    }
    this.trustedCounterparty.registry.resolve({ source: "host_registry", id: known.id, candidate: requested });
  }

  async call(name: string, args: unknown): Promise<AuthorizationToolResult> {
    if (typeof name !== "string" || !Object.hasOwn(authorizationToolSchemas, name)) {
      throw new AuthorizationError("unknown_tool", `Unknown authorization tool: ${String(name).slice(0, 64)}`);
    }
    const input = readObject(args, "tool arguments", "invalid_arguments");
    requireKeys(input, authorizationToolSchemas[name].required, [], "tool arguments", "invalid_arguments");

    if (name === "bitagent.authz.inspect") return this.gate.inspect(input.receipt);
    if (name === "bitagent.authz.settlement.submit") return this.gate.settle({ attemptId: input.attemptId, evidence: input.evidence });
    if (name === "bitagent.authz.meter.submit") {
      // Metered charges also consume principal authority. Historical settlement
      // reporting stays available so an authentic debit can still be reconciled.
      if (this.trustedCounterparty) this.checkGrantCounterparty(parseReceipt(input.receipt));
      return this.gate.chargeMeter({ receipt: input.receipt, event: input.event });
    }

    const rail = PAYMENT_TOOLS[name];
    const action = readObject(input.action, "action", "invalid_arguments");
    if (action.rail !== rail) throw new AuthorizationError("invalid_arguments", `${name} only accepts ${rail} actions`);
    this.checkCounterparty(input.receipt, action);
    const { ticket, ...visible } = await this.gate.authorize({ receipt: input.receipt, action });
    if (ticket && !visible.replayed) await this.dispatch(ticket, visible);
    return visible;
  }
}
