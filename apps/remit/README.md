# BitRemit 0.2

BitRemit gives step-by-step help in Palestinian Arabic, English and Spanish.
Start on the main screen and tap the language at the top to change it.
Open a topic directly or enter a few words in the optional local search.
No account details are needed. The payment dispute shortcut stays accessible
even when the search picks the wrong topic.

## Android and offline distribution

The [Android build](android/build.sh) packages the guide in an isolated WebView.
It declares no Android permissions. It includes a [small trained classifier](language/README.md)
that can suggest help topics. The guide has no account connection, transaction
signing or broadcast capability.

Use the BitRemit-test artifact from the branch's Android workflow. Verify its
checksums and extract the test APK. Each build signs with a fresh disposable
test identity. Reinstalling a different test build requires removing the prior
test APK. Production distribution requires a stable release signing identity.
Minimum API 26, target API 36. The emulator smoke test targets Android 15.
Check behavior on the intended phone before distributing to recipients.

To reproduce with Android SDK 36 and Build Tools 36.0.0 on Linux, set
ANDROID_HOME and run `bash android/build.sh` here. Python 3.11+, Java 17+,
zip and unzip are needed. This creates the signed test package and verifies
the bundled HTML against the standalone ZIP. To build just the portable
guide run `python package.py`. Extract BitRemit.zip and open BitRemit.html.
The unbuilt HTML source omits the optional topic model.

## What the model is allowed to do

The classifier only suggests support, payment verification, a provider or
wallet help. Selecting the suggestion requires a tap. A receipt question
can lead to an independent check and support. The regular P2P walkthrough
requires the user to confirm eligibility. Generated text has no role in
authorizing payments. Development tests cover the screen graph and verify
that arbitrary labels never open payment review.

The [Bonsai 2B experiment](bonsai/README.md) includes an optional verified
weight download and a trained classification head in a separate CPU companion.
The small offline model performed better on this development set. For that
reason only the small model ships in the Android application.

## Replay

```sh
node --experimental-strip-types --test "*.test.ts" language/intent.test.mjs
node --experimental-strip-types language/score.mjs
python -m unittest discover -s bonsai -v
```

## Optional Bitcoin deposit comparison

From a private terminal, run `node --experimental-strip-types check-btc.ts`.
The CLI uses the read-only key setup below. It checks BTC deposit availability
and compares the current native Bitcoin deposit address with the one already
displayed in the recipient's own Binance app. The inventory must agree with
the current address and contain a unique default. A historical entry alone
cannot establish that an address is usable. The client never returns the API
address. Binance describes [manual credit for some expired addresses](https://www.binance.com/en/support/faq/detail/853aaedc7f45430283abc7a25713c428).
An already sent payment goes to transaction history for reconciliation. Never
automatically resend. For a new invoice recheck the current address.
This is a string comparison. It cannot validate the address checksum, minimum,
sender eligibility, account ownership or actual deposit. Network errors,
incomplete data and tags stop the comparison. See the Binance
[network inventory](https://developers.binance.com/docs/wallet/capital/all-coins-info)
and [deposit API](https://developers.binance.com/docs/wallet/capital/deposite-address).

The [EspressoPay prototype](https://github.com/patrickdugan/EspressoVM/tree/57d16de0cf432eda1911a3c9e97db7d9f566f9e4/research/rolling-handle)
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
Re-run after checking the source account shown on the order. For an existing order, --lookup adds two signed GETs.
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
See [account migration](https://www.binance.com/en/support/faq/detail/d33306bf39ba4afca2b96833f74dc423),
[seller guidance](https://www.binance.com/en/support/faq/detail/360041106311)
and [appeal rules](https://www.binance.com/en/support/faq/detail/360041839052).
Policy inputs are self-reported except for order fields. The guide cannot authenticate
local fiat settlement or certify local eligibility. Country checks cover the studied
case only. Tests use synthetic responses. Live access and phone usability remain untested.
