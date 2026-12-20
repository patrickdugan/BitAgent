# Offline help topic classifier

The phone guide can embed `intent.js` directly. Call `globalThis.bitRemitIntent(text)`
with up to 300 UTF-16 code units. The return value names a help topic. Show
the topic as a suggestion, keep support reachable, and let the user choose.
The script has no account access or payment authority. It accepts no wallet or
network parameters. Keep the input field free of account details and secrets.

| Label | Suggested screen |
| --- | --- |
| wallet | Explain the balance type |
| provider | Check local payout options |
| receipt | Check the receiving account |
| support | Keep the payment in escrow and use official support |
| clarify | Offer the manual topic list |

## Training and replay

Run from this directory with Node 22.24 and LF checkouts.

```sh
node fit.mjs
node --experimental-strip-types --test intent.test.mjs
node --experimental-strip-types score.mjs
node fit.mjs --sft
```

The first command trains a local softmax classifier over normalized words and
character trigrams. It runs 26 deterministic passes over 220 synthetic utterances
and bundles quantized integer weights in 54,737 bytes of JavaScript. A conservative
rule can route explicit pressure, payment shortfalls or name mismatches to
support. Weak matches can defer to the topic list. A suggestion cannot certify
payment. Short or unfamiliar phrases can still be misclassified.

The final command prints 220 JSONL chat examples for a future Bonsai adapter
experiment. Each target is a single help label. No Bonsai weights are bundled
and this training run fits only the small independent classifier. Keep the
existing `../language-probe.ts` for a separate 40-row local Bonsai evaluation.

## Results and limits

[Development replay](result.json) covers ten utterances each in English,
standard Arabic, Palestinian Arabic, Arabic mixed with English and Spanish.
The Spanish examples live in `score.mjs`. The other 40 prompts come from the
existing public development probe. The unguarded classifier scored 48/50.
It missed an empty account in English and an inconsistent payer in Spanish.
We revised the support rules after seeing those errors. The resulting 50/50
describes regression coverage on those same examples. Training and development
share language patterns. Collect a separate consented test set with different
speakers before estimating accuracy or false-alarm rates on real recipients.
