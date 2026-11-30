# BitAgent `bdb-expanded` Adapters

Rank-8 LoRA adapters trained on the expanded Bitcoin DeFi Bench SFT split (`n=376` eval items across all teacher-skill families).

- Adapters `< 100 MB` (`2B`, `4B`, `9B`) are mirrored directly in this directory alongside their Hugging Face repos.
- The `27B` QLoRA adapter (`207.55 MiB`) exceeds GitHub's 100 MB file limit and is hosted on Hugging Face (`manifest.json` indexes all 4).

| Adapter | Base | Trained | Delta | `adapter.gguf` Size | GitHub Copy | Hugging Face |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| `bitagent-bonsai2-2b-bdbx-onebit-r8` | 0.5984 | **0.7846** | +18.62 pp | 29.83 MiB | [`bitagent-bonsai2-2b-bdbx-onebit-r8/adapter.gguf`](./bitagent-bonsai2-2b-bdbx-onebit-r8/adapter.gguf) | [AlephFunk/bitagent-bonsai2-2b-bdbx-onebit-r8](https://huggingface.co/AlephFunk/bitagent-bonsai2-2b-bdbx-onebit-r8) |
| `bitagent-bonsai2-4b-bdbx-onebit-r8` | 0.7852 | **0.8191** | +3.39 pp | 58.15 MiB | [`bitagent-bonsai2-4b-bdbx-onebit-r8/adapter.gguf`](./bitagent-bonsai2-4b-bdbx-onebit-r8/adapter.gguf) | [AlephFunk/bitagent-bonsai2-4b-bdbx-onebit-r8](https://huggingface.co/AlephFunk/bitagent-bonsai2-4b-bdbx-onebit-r8) |
| `bitagent-bonsai2-9b-bdbx-onebit-r8` | 0.6057 | **0.8630** | +25.73 pp | 76.53 MiB | [`bitagent-bonsai2-9b-bdbx-onebit-r8/adapter.gguf`](./bitagent-bonsai2-9b-bdbx-onebit-r8/adapter.gguf) | [AlephFunk/bitagent-bonsai2-9b-bdbx-onebit-r8](https://huggingface.co/AlephFunk/bitagent-bonsai2-9b-bdbx-onebit-r8) |
| `bitagent-bonsai25-27b-bdbx-gguf-qlora-r8` | 0.8025 | **0.9056** | +10.31 pp | 207.55 MiB | >100 MB (HF only) | [AlephFunk/bitagent-bonsai25-27b-bdbx-gguf-qlora-r8](https://huggingface.co/AlephFunk/bitagent-bonsai25-27b-bdbx-gguf-qlora-r8) |
