---
library_name: llama.cpp
tags: [lora, gguf, bonsai, ternary, bitcoin, bitagent]

---

# bitagent-bonsai2-2b-bdbx-onebit-r8

1-bit rank-8 LoRA on Ternary Bonsai 2 2B (PTQ1_0 GGUF), trained on the expanded Bitcoin DeFi Bench SFT rows (bitcoin-defi-bench 1e59b2a, every family with a teacher skill: 4, 5, 6, 7, 9, 10, 11, 12, 13, 14; multi-turn rows), training seeds 5000-5049.

## Files

- `adapter.gguf`: llama.cpp LoRA (`llama-server -m <base> --lora adapter.gguf`), sha256 `032300b3c1ebbd663856765208eeae21807b8f37f122cfc0a73be82b2e81d3d3`
- `adapter.safetensors`: the same adapter in PEFT-style tensors
- `result.json`, `train_log.jsonl`: the run record

## Base

- Ternary Bonsai 2 2B (PTQ1_0 GGUF)
- base GGUF `Ternary-Bonsai-2-2B-PTQ1_0.gguf`, sha256 `36061ad406df8a4903a6db005be350c50fabfaf717f9ef0acf4b76adcd9929fa`

## Training

- config `bdbx_onebit_b2_2b`; 150 optimizer steps; 7,815,168 LoRA parameters
- held-out loss 0.5102 (base) -> 0.2648 (adapter), teacher-forced greedy exact match 0.199 -> 0.523
- trained at commit `21de70780ae34e36187a07ec4d3ddaf4329982c5` of MoralityLabAI/Compactification-Theory (experiments/bonsai-gym)
- eval split, arm `b2-2b-base`: bdb 0.598 (n=376)
- eval split, arm `b2-2b-onebit`: bdb 0.785 (n=376)
