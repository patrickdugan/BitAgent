/** Host-only, hash-pinned authorization configuration. No HTTP or tool input
 * is accepted here. The external operator owns the config and its digest.
 */
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { AuthorizationError, IDENTIFIER, HEX32, readEnum, readObject, readString, requireKeys, sha256Hex } from "./canonical.js";
import { TrustedCounterpartyRegistry, type Counterparty } from "./counterparty-registry.js";
import { MERCHANT_ID, normalizeNodeId, normalizeOnchainAddress } from "./rails.js";
import { AuthorizationToolRegistry, type TicketDispatch, type TrustedCounterpartyPolicy } from "./tools.js";
import type { AuthorizationGate } from "./gate.js";
import type { Rail } from "./types.js";

const CODE = "invalid_configuration" as const;
const RAILS = ["card", "lightning", "onchain"] as const;
const NETWORKS = ["mainnet", "testnet", "testnet4", "signet", "regtest"] as const;
const MAX_BYTES = 256 * 1024;

export function parseHostAuthorityConfig(input: unknown): TrustedCounterpartyPolicy {
  const config = readObject(input, "authority config", CODE);
  requireKeys(config, ["schema", "counterparties", "bindings"], [], "authority config", CODE);
  if (config.schema !== "bitagent_host_authority_v1") throw new AuthorizationError(CODE, "unknown authority schema");
  if (!Array.isArray(config.counterparties) || !config.counterparties.length ||
      !Array.isArray(config.bindings) || !config.bindings.length ||
      config.counterparties.length > 1024 || config.bindings.length > 4096)
    throw new AuthorizationError(CODE, "nonempty bounded counterparties and bindings required");

  const entries = new Map<string, Counterparty>();
  for (const raw of config.counterparties) {
    const e = readObject(raw, "counterparty", CODE);
    const kind = readEnum(e.kind, "counterparty.kind", CODE, RAILS);
    const id = readString(e.id, "counterparty.id", CODE, /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/);
    if (entries.has(id)) throw new AuthorizationError(CODE, "duplicate counterparty id");
    let entry: Counterparty;
    switch (kind) {
      case "card":
        requireKeys(e, ["id", "kind", "merchantId"], [], "card counterparty", CODE);
        entry = { id, kind, merchantId: readString(e.merchantId, "merchantId", CODE, MERCHANT_ID) };
        break;
      case "lightning":
        requireKeys(e, ["id", "kind", "network", "payeeNodeId"], [], "Lightning counterparty", CODE);
        entry = { id, kind, network: readEnum(e.network, "network", CODE, NETWORKS),
                  payeeNodeId: normalizeNodeId(e.payeeNodeId, "payeeNodeId", CODE) };
        break;
      case "onchain": {
        requireKeys(e, ["id", "kind", "chain", "network", "address"], [], "onchain counterparty", CODE);
        const chain = readEnum(e.chain, "chain", CODE, ["bitcoin", "litecoin"] as const);
        const network = readEnum(e.network, "network", CODE, NETWORKS);
        const address = readString(e.address, "address", CODE, /^[A-Za-z0-9]{14,90}$/, 90);
        entry = { id, kind, chain, network, address: normalizeOnchainAddress(chain, network, address, CODE) };
        break;
      }
    }
    entries.set(id, entry);
  }

  const mappings = new Map<string, Map<Rail, string>>();
  for (const raw of config.bindings) {
    const b = readObject(raw, "binding", CODE);
    requireKeys(b, ["principalId", "rail", "counterpartyId"], [], "binding", CODE);
    const principal = readString(b.principalId, "principalId", CODE, IDENTIFIER);
    const rail = readEnum(b.rail, "rail", CODE, RAILS);
    const id = readString(b.counterpartyId, "counterpartyId", CODE, IDENTIFIER);
    if (entries.get(id)?.kind !== rail) throw new AuthorizationError(CODE, "binding missing or mismatched rail");
    let byRail = mappings.get(principal);
    if (!byRail) { byRail = new Map(); mappings.set(principal, byRail); }
    if (byRail.has(rail)) throw new AuthorizationError(CODE, "duplicate principal/rail binding");
    byRail.set(rail, id);
  }
  return {
    registry: new TrustedCounterpartyRegistry([...entries.values()]),
    counterpartyIdForPrincipal: (principalId, rail) => mappings.get(principalId)?.get(rail)
  };
}

export function loadHostAuthorityPolicy(env: Readonly<Record<string, string | undefined>>): TrustedCounterpartyPolicy {
  const path = env.BITAGENT_AUTHORITY_CONFIG_PATH;
  const hash = env.BITAGENT_AUTHORITY_CONFIG_SHA256;
  if (!path || !isAbsolute(path) || !hash || !HEX32.test(hash))
    throw new AuthorizationError(CODE, "absolute authority config path and lowercase SHA256 pin are required");
  const raw = readFileSync(path);
  if (raw.length > MAX_BYTES || sha256Hex(raw) !== hash)
    throw new AuthorizationError(CODE, "authority config size or SHA256 mismatch");
  let parsed: unknown;
  try { parsed = JSON.parse(raw.toString("utf8")); }
  catch { throw new AuthorizationError(CODE, "malformed authority config JSON"); }
  return parseHostAuthorityConfig(parsed);
}

/** Explicit production host factory. Never silently falls back to unpinned config. */
export function createHostAuthorizationTools(
  gate: AuthorizationGate, dispatch: TicketDispatch,
  env: Readonly<Record<string, string | undefined>> = process.env
): AuthorizationToolRegistry {
  return new AuthorizationToolRegistry(gate, dispatch, loadHostAuthorityPolicy(env));
}
