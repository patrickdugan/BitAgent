"""Unit tests for bit-exact PTQ1_0 decoding, Kronecker Sylvester FWHT, and Q4NX packers."""

from __future__ import annotations

import numpy as np
import torch

from bonsai_npu.gguf_reader import dequantize_ptq1_0, dequantize_q1_0, fwht_blocks_torch
from bonsai_npu.q4nx_pack import pack_q4_1_nx_from_fp32, pack_q4k_from_fp32, pack_q8nx_from_fp32


def test_ptq1_0_bit_exact_against_scalar_c_reference():
    rng = np.random.default_rng(42)
    raw = rng.integers(0, 256, size=(16, 28), dtype=np.uint8)
    scales = rng.uniform(0.01, 0.5, size=(16, 1)).astype(np.float16)
    raw[:, 26:28] = scales.view(np.uint8)
    vec = dequantize_ptq1_0(raw.tobytes(), (16, 128))

    pow3 = [1, 3, 9, 27, 81, 243]
    stages = [32, 16, 8]
    ref = np.zeros((16, 128), dtype=np.float32)
    for i in range(16):
        d = float(raw[i, 26:28].view(np.float16)[0])
        qs, qh = raw[i, 0:24], raw[i, 24:26]
        o, j = 0, 0
        for c in stages:
            while j + c <= 24:
                for nn in range(5):
                    for m in range(c):
                        q = (int(qs[j + m]) * pow3[nn]) & 0xFF
                        xi = (q * 3) >> 8
                        ref[i, o] = float(xi - 1) * d
                        o += 1
                j += c
        for nn in range(4):
            for h in range(2):
                q = (int(qh[h]) * pow3[nn]) & 0xFF
                xi = (q * 3) >> 8
                ref[i, o] = float(xi - 1) * d
                o += 1

    assert np.array_equal(vec, ref)


def test_q1_0_bit_exact():
    raw = bytearray(18)
    raw[0:2] = np.array([0.25], dtype=np.float16).tobytes()
    raw[2] = 0b10101010
    out = dequantize_q1_0(bytes(raw), (1, 128))
    expected_first8 = np.array([-0.25, 0.25, -0.25, 0.25, -0.25, 0.25, -0.25, 0.25], dtype=np.float32)
    assert np.array_equal(out[0, :8], expected_first8)


def test_kronecker_fwht_exactness():
    torch.manual_seed(0)
    for B in (64, 512, 1024, 4096):
        x = torch.randn(4, B)
        y = fwht_blocks_torch(x, B)
        x_rec = fwht_blocks_torch(y, B)
        assert (x_rec - x).abs().max().item() < 1e-5
        idx = np.arange(B, dtype=np.uint32)
        h_col = np.where(np.bitwise_count(idx & np.uint32(17)) & 1, -1.0, 1.0).astype(np.float32) / (B ** 0.5)
        spot = x @ torch.from_numpy(h_col)
        assert (y[:, 17] - spot).abs().max().item() < 1e-5


def test_q4nx_pack_shapes_and_accuracy():
    torch.manual_seed(7)
    w = torch.randn(64, 512) * 0.05
    p4k, err4k = pack_q4k_from_fp32(w)
    assert tuple(p4k.shape) == (2, 2, 4736) and p4k.dtype == torch.int8 and err4k < 0.12
    p8, err8 = pack_q8nx_from_fp32(w)
    assert tuple(p8.shape) == (2, 2, 8704) and p8.dtype == torch.int8 and err8 < 0.02
    p41, err41 = pack_q4_1_nx_from_fp32(w, parallel_size=16, keep_block_in_2d=False)
    assert tuple(p41.shape) == (4, 5120) and p41.dtype == torch.int8 and err41 < 0.12
