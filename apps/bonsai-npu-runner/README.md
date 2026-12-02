# Bonsai NPU Runner (AMD Ryzen AI XDNA2 / RAM)

Native AMD Ryzen AI **XDNA2 (AIE2P)** NPU runner for the **PrismML Bonsai 2 & Bonsai 2.5** series (plus Bonsai 1 8B), executing **100% on the NPU + system RAM** with **0 MiB discrete GPU VRAM**.

Built and verified on **AMD Ryzen AI 9 365 w/ Radeon 880M** (`NPU Strix`, `aie2p`, XRT `2.19.0`, NPU Driver `32.0.203.314`, 48 GB system RAM).

## Architecture

PrismML's Bonsai 2 and Bonsai 2.5 GGUFs store ternary `PTQ1_0` (GGML type 143, 1.76 bpw) weights in a **blockwise normalized Sylvester Walsh-Hadamard rotated basis** (`prism.hadamard.version` 1 & 2, with explicit per-width signs and `gdn_v_grouped` Gated DeltaNet head layouts).

`bonsai-npu` adapts these checkpoints directly onto AMD Strix Point XDNA2 hardware via signed AIE2P `.xclbin` overlays (FastFlowLM v1.0.14 runtime):

1. **Exact `PTQ1_0` / `Q1_0` / `PQ2_0` / `Q4_0` Decoder (`bonsai_npu/gguf_reader.py`)**: Memory-mapped pure-Python GGUF v3 reader with bit-exact base-3 trit LUT decoding (verified `max_diff = 0.0` against PrismML `llama.cpp`).
2. **Kronecker-Factored Sylvester Hadamard Un-Rotation**: Applies $W_{\text{primal}} = \text{FWHT}_B(W_f) \odot s$ using L1-cache-resident BLAS Kronecker factorization $H_{A \cdot B} = H_A \otimes H_B$ (`max_diff <= 1.4e-6`), preserving `gdn_v_grouped` head alignment for `ssm_out` and v2 tied embeddings.
3. **Byte-Exact AIE2P NPU2 Packing (`bonsai_npu/q4nx_pack.py`)**:
   - `Q4_K` (`q4k_block_t`, 4736 B per 32×256 chunk) with BF16 super-block scale/min refit for all Qwen3.5 / Qwen3.8 linear projections and MTP layers.
   - `Q8_0` (`q8nx`, 8704 B per 32×256 chunk) for embeddings, LM head, and GDN `alpha`/`beta` decode projections (+ BF16 prefill copies).
   - `Q4_1` (`q41_block_t`, 5120 B per 32×256 chunk) for Qwen3-8B (`Bonsai-8B-Q1_0.gguf`).
4. **Signed XDNA2 Execution (`bonsai_npu/runner.py`)**: Self-contained CLI & OpenAI-compatible HTTP server routing directly to `Qwen3.5-{2B,4B,9B}-NPU2`, `Qwen3.8-27B-NPU2` (including `MTP_layer.xclbin` + `lm_head_8.xclbin` speculative decoding), and `Qwen3-8B-NPU2`.

## Supported Models

| Tag | Source GGUF | NPU2 XCLBIN Bundle | Architecture | RAM (`model.q4nx`) |
|---|---|---|---|---:|
| `bonsai-2:2b` | `Ternary-Bonsai-2-2B-PTQ1_0.gguf` | `Qwen3.5-2B-NPU2` | Qwen3.5 2B (24L, tied) | 1.25 GiB |
| `bonsai-2:4b` | `Ternary-Bonsai-2-4B-PTQ1_0.gguf` | `Qwen3.5-4B-NPU2` | Qwen3.5 4B (32L, tied) | 2.56 GiB |
| `bonsai-2:9b` | `Ternary-Bonsai-2-9B-PTQ1_0.gguf` | `Qwen3.5-9B-NPU2` | Qwen3.5 9B (32L) | 6.64 GiB |
| `bonsai-2:27b` | `Ternary-Bonsai-2-27B-PTQ1_0.gguf` | `Qwen3.8-27B-NPU2` | Qwen3.8 27B (64L) | ~15.5 GiB |
| `bonsai-2:27b-mtp` | `Ternary-Bonsai-2-27B-PTQ1_0-mtp25graft.gguf` | `Qwen3.8-27B-NPU2` | Qwen3.8 27B + MTP | ~15.9 GiB |
| `bonsai-2.5:27b` | `Ternary-Bonsai-2.5-27B-PTQ1_0.gguf` | `Qwen3.8-27B-NPU2` | Qwen3.8 27B (64L) | ~15.5 GiB |
| `bonsai-2.5:27b-mtp` | `Ternary-Bonsai-2.5-27B-PTQ1_0-mtp.gguf` | `Qwen3.8-27B-NPU2` | Qwen3.8 27B + MTP | 15.92 GiB |
| `bonsai-1:8b` | `Bonsai-8B-Q1_0.gguf` | `Qwen3-8B-NPU2` | Qwen3 8B (36L) | ~5.2 GiB |

## Verified Live Benchmarks (AMD Ryzen AI 9 365 Strix Point XDNA2 NPU, `--pmode turbo`, RAM-only)

Measured on-device while discrete GPU VRAM remained completely untouched (`0 MiB` allocated by `flm.exe`, verified via `nvidia-smi` and `xrt-smi examine -r all`):

| Model Tag | `model.q4nx` (RAM) | Prefill Speed | Decode Speed | MTP Speculative | XRT NPU Delta | Fidelity vs `llama-prism` CPU |
|---|---:|---:|---:|---|---:|---|
| `bonsai-2:2b` | 1.25 GiB (356 tensors) | 496.1 tok/s (2k) | 9.12 tok/s | — | +867 | Verified (`Tokyo`, `fib(n)`) |
| `bonsai-2:4b` | 2.56 GiB (474 tensors) | 234.6 tok/s (2k) | 4.70 tok/s | — | +879 | Exact (`391`, `Tokyo`, `fib(n)`) |
| `bonsai-2:9b` | 6.64 GiB (475 tensors) | 164.5 tok/s (2k) | 2.72 tok/s | — | +930 | Exact (`391`, `Tokyo`, `fib(n)`) |
| `bonsai-2.5:27b-mtp` | 15.92 GiB (962 tensors) | 81.9 tok/s (4k) | 2.33 tok/s (4k) | Active (2.16–4.00 accept, up to 57.1% hit) | +3294 | Exact (`391`, `Tokyo`, Y-comb `fib(n)`, `<think>` `x=6`) |

## Quickstart

```powershell
cd apps\bonsai-npu-runner

# 1. Fetch FastFlowLM v1.0.14 Windows runtime + signed Strix Point AIE2P xclbins
.\bonsai-npu.cmd setup

# 2. Verify AMD XDNA2 NPU hardware & driver
.\bonsai-npu.cmd validate

# 3. Convert any local Bonsai GGUF (defaults to ~/models; override with BONSAI_MODELS_DIR or pass a path)
.\bonsai-npu.cmd convert bonsai-2:2b
.\bonsai-npu.cmd convert bonsai-2.5:27b-mtp --storage-dir D:\bonsai-npu-models

# 4. Run single-shot or interactive inference on NPU (RAM-only, 0 GPU VRAM)
.\bonsai-npu.cmd run bonsai-2.5:27b-mtp -p "Solve 2x + 7 = 19 for x." --think 1 --pmode turbo
.\bonsai-npu.cmd run bonsai-2.5:27b-mtp --ctx-len 8192 --pmode turbo

# 5. Start OpenAI-compatible HTTP server on NPU (http://127.0.0.1:52625/v1/chat/completions)
.\bonsai-npu.cmd serve bonsai-2.5:27b-mtp --port 52625 --ctx-len 8192 --pmode turbo

# 6. Benchmark prefill & decode throughput
.\bonsai-npu.cmd bench bonsai-2.5:27b-mtp --ctx-len 4096 --pmode turbo
```

## Environment Variables

- `BONSAI_MODELS_DIR` — Root directory of source Bonsai `.gguf` files (default: `~/models`).
- `BONSAI_NPU_MODELS_DIR` — Directory where converted `*-NPU2` folders are registered (default: `apps/bonsai-npu-runner/models`).
- `BONSAI_NPU_STORAGE_DIR` — Optional alternate drive/folder for large 27B `.q4nx` packages (linked via NTFS junction / symlink).
- `BONSAI_NPU_FLM_DIR` — Path to extracted FastFlowLM runtime (default: `apps/bonsai-npu-runner/flm-bin/extracted`).
- `PRISM_LLAMA_SERVER` — Path to PrismML `llama-server` CPU binary for `tests/verify_against_prism.py`.
