---
library_name: llama.cpp
tags: [lora, gguf, bonsai, ternary, bitcoin, bitagent]

---

# bitagent-bonsai2-9b-bdbx-onebit-r8

1-bit rank-8 LoRA on Ternary Bonsai 2 9B (PTQ1_0 GGUF), trained on the expanded Bitcoin DeFi Bench SFT rows (bitcoin-defi-bench 1e59b2a, every family with a teacher skill: 4, 5, 6, 7, 9, 10, 11, 12, 13, 14; multi-turn rows), training seeds 5000-5049.

## Files

- `adapter.gguf`: llama.cpp LoRA (`llama-server -m <base> --lora adapter.gguf`), sha256 `8d27162eb495c12a2446cbe78dc9ef431daa5d8e1abe9379dcd98525c2d181f9`
- `adapter.safetensors`: the same adapter in PEFT-style tensors
- `result.json`, `train_log.jsonl`: the run record

## Base

- Ternary Bonsai 2 9B (PTQ1_0 GGUF)
- base GGUF `Ternary-Bonsai-2-9B-PTQ1_0.gguf`, sha256 `3561df7ac7d26a71ffa991ac2db740b10841c3a350aa2676ccd3ff5d428b4e8b`

## Training

- config `bdbx_onebit_b2_9b`; 150 optimizer steps; 20,054,016 LoRA parameters
- held-out loss 0.3948 (base) -> 0.2459 (adapter), teacher-forced greedy exact match 0.240 -> 0.633
- trained at commit `d10e638bb0a50ed6b1202bcfe89e14c758e429b2` of MoralityLabAI/Compactification-Theory (experiments/bonsai-gym)
- eval split, arm `b2-9b-base`: bdb 0.606 (n=376)
- eval split, arm `b2-9b-onebit`: bdb 0.863 (n=376)
