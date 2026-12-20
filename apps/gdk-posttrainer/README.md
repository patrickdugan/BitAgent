# GDK post-trainer for BitAgent

Open [the offline viewer](gdk/posttrain.html) locally or read [When should a model delegate?](papers/rlm/harness.md). The viewer compares direct reading, a persistent workspace, and delegation on 240 simulated packets. Change the reading window to see when the learned policy loses its advantage.

This experiment runs separately from BitAgent Desktop. It has no wallet tools or access to payment flows. The trainer updates a routing policy and leaves language-model weights frozen.

## Reproduce the simulation

From this directory, use an active Python 3.12 virtual environment with Git available. Installation fetches the pinned [DataGoblin implementation](https://github.com/MoralityLabAI/DataGoblin/tree/fe62bf113c2827e7a3f3676687e59b92cbad0de0). The demo and tests run locally with no inference credentials.

```sh
python -m pip install -r requirements.txt "pytest>=8"
python -m pytest -q tests/unit
gdk-posttrain demo --out runs/demo
gdk-posttrain route --policy runs/demo/policy.json --width 16
```

Use a fresh output directory for each run. In the viewer, open `runs/demo/evaluation.json`. The default policy uses direct reading for four and eight records and a workspace for larger packets. The call counts are simulated. For real paired evaluations, follow the [collection and fitting guide](https://github.com/MoralityLabAI/DataGoblin/blob/fe62bf113c2827e7a3f3676687e59b92cbad0de0/gdk/RLM.md#fit-a-routing-policy).

## Prime Agent probe

The [probe](gdk/prime_probe.py), [relay](gdk/prime_guard.py), [Linux sandbox](gdk/prime_sandbox.sh), viewer, study and tests match the pinned DataGoblin revision. The probe defaults to a scripted provider. The optional loopback tests expect `PRIME_TEST_BINARY` and `PRIME_TEST_KERNEL` pointing to Prime Agent 0.10.10 and its installed kernel interpreter.

Live mode requires the [isolated Linux setup](https://github.com/MoralityLabAI/DataGoblin/blob/fe62bf113c2827e7a3f3676687e59b92cbad0de0/gdk/RLM.md#reproduce-the-prime-probe) and both `--live` and `--free-only`. The relay checks permission and four zero rates before each request and admits only `PrimeIntellect/INTELLECT-4-free` across the tree. Fallback or quota signals close it for the run. The relay relies on Prime to honor its catalog. Use only synthetic data and keep the key outside both repositories.
