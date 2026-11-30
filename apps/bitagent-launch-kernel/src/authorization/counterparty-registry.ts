/** A host-owned trusted-counterparty registry. Wallet history, tool output,
 * token symbols, short addresses and social messages never add authority.
 *
 * Use as a PRE-AUTHORIZATION check before calling the existing signed-grant
 * gate. The grant gate remains the final transaction authority.
 */
export type Counterparty =
  | { kind: "onchain"; id: string; chain: "bitcoin" | "litecoin"; network: string; address: string }
  | { kind: "lightning"; id: string; network: string; payeeNodeId: string }
  | { kind: "card"; id: string; merchantId: string }
  | { kind: "token"; id: string; chainId: string; contractAddress: string };

export type CounterpartyEvidence = {
  source: "host_registry" | "wallet_history" | "tool_response" | "message";
  id: string;
  candidate: Counterparty;
};

const OWN = Object.prototype.hasOwnProperty;
const ASCII = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

/** Reject duplicate IDs, confusable registry entries, and mutable callers. */
export class TrustedCounterpartyRegistry {
  private readonly entries = new Map<string, Counterparty>();

  constructor(entries: Counterparty[]) {
    for (const e of entries) {
      if (!ASCII.test(e.id) || this.entries.has(e.id) || !this.valid(e)) {
        throw new Error("invalid_or_duplicate_counterparty");
      }
      this.entries.set(e.id, Object.freeze({ ...e }));
    }
  }

  private valid(e: Counterparty): boolean {
    if (!e || !OWN.call(e, "kind")) return false;
    switch (e.kind) {
      case "onchain": return /^(bitcoin|litecoin)$/.test(e.chain) &&
        e.network.length > 0 && /^[a-zA-Z0-9]{14,90}$/.test(e.address);
      case "lightning": return e.network.length > 0 &&
        /^[0-9a-f]{66}$/.test(e.payeeNodeId);
      case "card": return /^[A-Za-z0-9_.:-]{1,128}$/.test(e.merchantId);
      case "token": return /^[A-Za-z0-9_.:-]{1,128}$/.test(e.chainId) &&
        /^0x[0-9a-fA-F]{40}$/.test(e.contractAddress);
    }
    return false;
  }

  /** Must be called by trusted host code. Never populate from untrusted data. */
  resolve(evidence: CounterpartyEvidence): Counterparty {
    if (evidence.source !== "host_registry") throw new Error("untrusted_counterparty_source");
    const known = this.entries.get(evidence.id);
    if (!known || !this.valid(evidence.candidate)) throw new Error("counterparty_unregistered");
    if (!this.equals(known, evidence.candidate)) throw new Error("counterparty_mismatch");
    return { ...known };
  }

  private equals(a: Counterparty, b: Counterparty): boolean {
    if (a.kind !== b.kind || a.id !== b.id) return false;
    // Full addresses matter. In particular NEVER compare prefixes/suffixes
    // copied from a transaction history or display label.
    switch (a.kind) {
      case "onchain": return b.kind === "onchain" && a.chain === b.chain &&
        a.network === b.network && a.address === b.address;
      case "lightning": return b.kind === "lightning" && a.network === b.network &&
        a.payeeNodeId === b.payeeNodeId;
      case "card": return b.kind === "card" && a.merchantId === b.merchantId;
      case "token": return b.kind === "token" && a.chainId === b.chainId &&
        a.contractAddress.toLowerCase() === b.contractAddress.toLowerCase();
    }
  }
}
