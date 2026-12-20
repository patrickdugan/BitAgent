import json
import unittest
from topic import BASE, classify, SHA


class HeadTests(unittest.TestCase):
    def test_artifact(self):
        head=json.loads((BASE/"head.json").read_text())
        self.assertEqual(head["model_sha256"],SHA)
        self.assertEqual(head["pooling"],"last")
        self.assertEqual(head["normalization"],"l2")
        self.assertEqual([len(r) for r in head["weight"]],[2048]*5)
        self.assertIn(classify(head,[1]*2048),head["labels"])
        for x in ([0]*2048,[1]*2047,[float("nan")]*2048):
            with self.assertRaises(ValueError):
                classify(head,x)
        with self.assertRaises(ValueError):
            classify({**head,"labels":["send"]},[1]*2048)

    def test_reports(self):
        prompted=json.loads((BASE/"prompt-scores.json").read_text())["scores"]
        fitted=json.loads((BASE/"scores.json").read_text())["development"]
        for scores,exact,missed in [(prompted,12,14),(fitted,28,11)]:
            self.assertEqual(sum(x["n"] for x in scores.values()),40)
            self.assertEqual(sum(x["exact"] for x in scores.values()),exact)
            self.assertEqual(sum(x["missedSupport"] for x in scores.values()),missed)
            for x in scores.values():
                self.assertEqual(len(x["misses"])+x["exact"],x["n"])


if __name__=="__main__":
    unittest.main()
