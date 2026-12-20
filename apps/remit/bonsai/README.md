# BitRemit language experiment

The optional desktop companion uses the [PrismML fork](https://github.com/PrismML-Eng/llama.cpp)
and the [429,183,456-byte text weights](https://huggingface.co/prism-ml/Ternary-Bonsai-2-2B-gguf/blob/a6032a5089ac27e96be3a80c7b42d1ad0bd89887/SHA256SUMS).
Use an isolated local machine, synthetic text only and an unused loopback port 52629.
No keys or private account data are required. The companion has no payment interface.

From this folder with Python 3.11+ and PrismML llama-server on PATH:

```sh
python topic.py --download
python topic.py --model /path/to/Ternary-Bonsai-2-2B-PTQ1_0.gguf --server /path/to/llama-server
python -m unittest -v
```

The first command optionally downloads and verifies the pinned public weights.
The second runs with an existing file. Type one sample sentence per line.
An empty line stops the process. A model already present on disk was verified
and used for the run. The network download was not exercised.

## Reproduction

Using NumPy 2.5.4, Python 3.12.10 and Node 22.24.0, run
`python fit_head.py /path/to/llama-server /path/to/model.gguf` in a scratch working copy.
This writes head.json and scores.json. The fit uses the entire 220-line synthetic
training set in ../language/train.tsv. It freezes the model and learns five
linear classifiers jointly by ridge regression on unit-normalized last-token
features. The 2,048 input dimensions and five biases yield 10,245 coefficients.
This is a classifier head. It leaves all transformer layers untouched.

For the unmodified baseline use the same server in generation mode with
`-ngl 0 --device none -t 4 -c 2048 --parallel 1 --jinja --port 52625 --alias bonsai-2:2b`
and the same model. Run `node --experimental-strip-types ../language-probe.ts`.
The recorded run redirected the probe to port 52629. Both runs used the CPU
build of PrismML b12178 on Windows. Sampling used temperature 0, a 24-token
limit and exact labels. A malformed label counts as a miss. The host submitted
40 development prompts to each method.

| Language | Prompt | Linear head | Offline classifier before rules |
| --- | ---: | ---: | ---: |
| English | 4/10 | 5/10 | 9/10 |
| Modern Standard Arabic | 4/10 | 5/10 | 10/10 |
| Palestinian Arabic | 2/10 | 9/10 | 10/10 |
| Mixed Arabic and English | 2/10 | 9/10 | 10/10 |
| Total | 12/40 | 28/40 | 39/40 |
| Missed support prompts | 14/20 | 11/20 | 1/20 |

The prompted run produced 18 off-format replies. The linear head missed
every English and standard Arabic support case. A separate smoke check of
topic.py reproduced a missed English pressure example. Keep the learned
head out of user-facing decisions. The phone package uses the compact
classifier plus fallback rules. The separate Spanish fixtures were scored
only for that classifier. These small synthetic exercises were used during
development and cannot estimate real recipient performance.
