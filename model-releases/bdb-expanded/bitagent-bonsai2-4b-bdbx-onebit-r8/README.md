---
library_name: llama.cpp
tags: [lora, gguf, bonsai, ternary, bitcoin, bitagent]

---

# bitagent-bonsai2-4b-bdbx-onebit-r8

1-bit rank-8 LoRA on Ternary Bonsai 2 4B (PTQ1_0 GGUF), trained on the expanded Bitcoin DeFi Bench SFT rows (bitcoin-defi-bench 1e59b2a, every family with a teacher skill: 4, 5, 6, 7, 9, 10, 11, 12, 13, 14; multi-turn rows), training seeds 5000-5049.

## Files

- `adapter.gguf`: llama.cpp LoRA (`llama-server -m <base> --lora adapter.gguf`), sha256 `1aac2b0120259ca722ab7bb1f0459dd45efd5e0ff7acd750ee7dca57f054170d`
- `adapter.safetensors`: the same adapter in PEFT-style tensors
- `result.json`, `train_log.jsonl`: the run record

## Base

- Ternary Bonsai 2 4B (PTQ1_0 GGUF)
- base GGUF `Ternary-Bonsai-2-4B-PTQ1_0.gguf`, sha256 `56711263ec9a9ffeaa74a3a0e58dece8127cf9268404746c721113ca76994d60`

## Training

- config `bdbx_onebit_b2_4b`; 150 optimizer steps; 15,237,120 LoRA parameters
- held-out loss 0.4079 (base) -> 0.2529 (adapter), teacher-forced greedy exact match 0.384 -> 0.607
- trained at commit `21de70780ae34e36187a07ec4d3ddaf4329982c5` of MoralityLabAI/Compactification-Theory (experiments/bonsai-gym)
- eval split, arm `b2-4b-base`: bdb 0.785 (n=376)
- eval split, arm `b2-4b-onebit`: bdb 0.819 (n=376)
