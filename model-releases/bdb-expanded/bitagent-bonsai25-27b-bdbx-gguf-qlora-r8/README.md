---
library_name: llama.cpp
tags: [lora, gguf, bonsai, ternary, bitcoin, bitagent]
base_model: prism-ml/Ternary-Bonsai-2.5-27B-GGUF
---

# bitagent-bonsai25-27b-bdbx-gguf-qlora-r8

Rank-8 GGUF QLoRA on the frozen Ternary Bonsai 2.5 27B PTQ1_0 weights, trained on the expanded Bitcoin DeFi Bench SFT rows (bitcoin-defi-bench 1e59b2a, every family with a teacher skill: 4, 5, 6, 7, 9, 10, 11, 12, 13, 14; multi-turn rows), training seeds 5000-5049.

## Files

- `adapter.gguf`: llama.cpp LoRA (`llama-server -m <base> --lora adapter.gguf`), sha256 `4514eb9680fdce3f549e0dcdb0ed0fb47bd49aa48ac0e41d6dbb43e56f4a24ba`
- `adapter.safetensors`: the same adapter in PEFT-style tensors
- `result.json`, `train_log.jsonl`: the run record

## Base

- prism-ml/Ternary-Bonsai-2.5-27B-GGUF
- base GGUF `Ternary-Bonsai-2.5-27B-PTQ1_0.gguf`, sha256 `929560ec9d37cf3cadd4b00cc87b51c570082a628dd830b4692dc0b2ed18dbbe`

## Training

- config `bdbx_qlora_b25_27b`; 150 optimizer steps; 54,394,880 LoRA parameters
- held-out loss 0.3554 (base) -> 0.2345 (adapter), teacher-forced greedy exact match 0.286 -> 0.729
- trained at commit `21de70780ae34e36187a07ec4d3ddaf4329982c5` of MoralityLabAI/Compactification-Theory (experiments/bonsai-gym)
- eval split, arm `b25-27b-plain-base`: bdb 0.803 (n=376)
- eval split, arm `b25-27b-qlora`: bdb 0.906 (n=376)
