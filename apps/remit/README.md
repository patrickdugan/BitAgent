# BitRemit • offline phone guide

Save [BitRemit.html](BitRemit.html) and open it in a browser with JavaScript.
The portable guide opens in Palestinian Arabic. Switch to English at any step.
It uses no external services or local storage. For local distribution run
`python package.py` with Python 3.11+. The ZIP contains the guide and plain-text
instructions. The CLI tools stay on the operator's device.

The screens are hand-written and separate from the terminal implementation.
Local payout questions lead to the provider checklist. The general P2P walkthrough
requires an explicit eligibility answer. An existing payment dispute can open
the support screen directly. The HTML cannot check an account or transact.

## Model experiment

Start with one frozen [Bonsai 2 2B text model](https://huggingface.co/prism-ml/Ternary-Bonsai-2-2B-gguf).
Its dense ternary file is 0.43 GB before runtime memory. Use the
[local runner](../bonsai-npu-runner/README.md) with bonsai-2:2b on port 52625
or an equivalent loopback chat server. The benchmark is separate from the guide.

```sh
node --experimental-strip-types language-probe.ts bonsai-2:2b
node --experimental-strip-types --test "*.test.ts"
```

The probe submits 40 synthetic examples, ten each for English, Modern Standard
Arabic, Palestinian Arabic and mixed speech. Report exact labels, invalid
answers and missed support cases per slice. The server must return the final
label only. Local probe execution had no available model. No score or adapter
quality claim follows from the scorer tests. These public examples are for
development. Use fresh speaker-disjoint examples for any release decision.

If the frozen model misses dialect or code-switching cases, compare a single
bilingual intent adapter with it under identical inference settings. Include
negated receipts, amounts, spelling variation and pressure to release. Keep all
payment checks in deterministic code. A future model can suggest a help topic,
with the recipient choosing the screen. Keep generated prose out of approval.

## Optional Bitcoin deposit comparison

From a private terminal, run `node --experimental-strip-types check-btc.ts`.
The CLI uses the read-only key setup below. It checks BTC deposit availability
and compares the current native Bitcoin deposit address with the one already
displayed in the recipient's own Binance app. It never returns the API address.
This is a string comparison. It cannot validate the address checksum, minimum,
sender eligibility, account ownership or actual deposit. Network errors,
incomplete data and tags stop the comparison. See the Binance
[network inventory](https://developers.binance.com/docs/wallet/capital/all-coins-info)
and [deposit API](https://developers.binance.com/docs/wallet/capital/deposite-address).

The [EspressoPay prototype](https://github.com/patrickdugan/EspressoVM/tree/b838035154189cff64c9fe04ac1d9ebf93f55a51/research/rolling-handle)
only issues dummy regtest scripts. A future direct exchange invoice would need
a distinct destination type binding the recipient's authenticated handle,
asset, network, amount, expiry and exact exchange address. Verify the current
target before any wallet approval. An exchange can return an old address.
If fresh destinations are required, fail closed on reuse and never substitute
a cached address. A first hop to independent custody and a later exchange
deposit add a second transaction and fee. USDC requires a separate token
and network integration. No exchange route inherits EspressoVM protections.

## Terminal guide

From this directory, use Node 22.13 or newer. The default Arabic guide works offline.
Append `--en` for English.

```sh
node --experimental-strip-types guide.ts
node --experimental-strip-types guide.ts --p2p
node --experimental-strip-types guide.ts --p2p --lookup
node --experimental-strip-types --test remit.test.ts
```

The first command asks which app and currency the recipient can spend.
Trust Wallet [receives crypto](https://trustwallet.com/blog/academy/sending-and-receiving-crypto-trust-wallet-basics).
A local fiat payment needs a separately supported bank or payment account.
For Palestine, ask a licensed remittance operator to confirm delivery into that account and quote net proceeds.
[Article 14](https://mjr.ogb.gov.ps/Decrees/ViewText/33225/) restricts virtual-asset trading pending regulation.
We could not confirm authorization for this route. Binance [discontinued ILS P2P](https://www.binance.com/en/support/announcement/detail/cc5cf5c10baf453da50793e92a853375).
The guide stops before asking for an order number in those cases.

For eligible markets, --p2p uses the recipient's answers to show the next screen.
Re-run after reviewing Funding. For an existing order, --lookup adds two signed GETs.
Use a dedicated reading-only HMAC key loaded locally as BINANCE_API_KEY and
BINANCE_API_SECRET through your own secret manager. Restrict IP access where possible.
Keep credentials off chat and out of command arguments. The CLI prompts for the
order number locally. Use a private terminal. Never run untrusted agents with these
variables. The client rejects unexpected permission fields and enabled write scopes.
It searches one page of 100 recent SELL records within Binance's default period.
If the record is missing, stale or inconsistent, check the order in Binance.
A payment claim prompts an independent check of the receiving account.
Only the user operates the exchange. No order placement, withdrawal or escrow release API.

## Integration log

The adapter uses the [permission response](https://developers.binance.com/docs/wallet/account/api-key-permission)
and [C2C history](https://developers.binance.com/docs/c2c/rest-api).
See [seller guidance](https://www.binance.com/en/support/faq/detail/360041106311)
and [appeal rules](https://www.binance.com/en/support/faq/detail/360041839052).
Policy inputs are self-reported except for order fields. The guide cannot authenticate
local fiat settlement or certify local eligibility. Country checks cover the studied
case only. Tests use synthetic responses. Live access and phone usability remain untested.
