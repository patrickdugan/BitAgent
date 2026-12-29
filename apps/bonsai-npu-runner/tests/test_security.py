"""Security regression tests for Zip Slip prevention and Hermes candidate-only client."""

from __future__ import annotations

import importlib.util
import tempfile
import unittest
import zipfile
from pathlib import Path

from bonsai_npu.runner import _safe_extract_zip


def _load_bitagent_candidate():
    script = (
        Path(__file__).resolve().parents[3]
        / "android"
        / "termux"
        / "hermes-skill"
        / "scripts"
        / "bitagent_candidate.py"
    )
    spec = importlib.util.spec_from_file_location("bitagent_candidate", script)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class SecurityRegressionTests(unittest.TestCase):
    def test_safe_extract_zip_blocks_zip_slip_and_symlinks(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dest = root / "extract"
            dest.mkdir()

            traversal_zip = root / "traversal.zip"
            with zipfile.ZipFile(traversal_zip, "w") as zf:
                zf.writestr("../escaped.txt", "pwned")
            with zipfile.ZipFile(traversal_zip, "r") as zf:
                with self.assertRaises(ValueError):
                    _safe_extract_zip(zf, dest)
            self.assertFalse((root / "escaped.txt").exists())

            symlink_zip = root / "symlink.zip"
            with zipfile.ZipFile(symlink_zip, "w") as zf:
                info = zipfile.ZipInfo("link")
                info.external_attr = (0o120777 << 16)
                zf.writestr(info, "/etc/passwd")
            with zipfile.ZipFile(symlink_zip, "r") as zf:
                with self.assertRaises(ValueError):
                    _safe_extract_zip(zf, dest)

            good_zip = root / "good.zip"
            with zipfile.ZipFile(good_zip, "w") as zf:
                zf.writestr("nested/ok.txt", "hello")
            with zipfile.ZipFile(good_zip, "r") as zf:
                _safe_extract_zip(zf, dest)
            self.assertEqual((dest / "nested" / "ok.txt").read_text(encoding="utf-8"), "hello")

    def test_hermes_candidate_client_blocks_workflow_id_traversal(self) -> None:
        mod = _load_bitagent_candidate()
        self.assertEqual(mod.safe_workflow_segment("workflow_abc-123.v1"), "workflow_abc-123.v1")
        for bad in (
            "../tools/bitagent.action.execute",
            "../tools/bitagent.action.execute#",
            "../operator/reserve-intake",
            "wf/../../tools/foo",
            "wf?x=1",
            "..",
            ".",
            "",
        ):
            with self.assertRaises(ValueError, msg=bad):
                mod.safe_workflow_segment(bad)


if __name__ == "__main__":
    unittest.main()
