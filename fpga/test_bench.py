import hashlib
import json
import unittest
from pathlib import Path

from bench import COUNT, HEADER, STRIDE, compare


class CaptureTests(unittest.TestCase):
    def setUp(self):
        self.frame = HEADER + bytes(range(STRIDE)) * COUNT

    def test_complete(self):
        self.assertEqual(compare(self.frame, self.frame)["records"], COUNT)

    def test_archived_inputs_and_scope(self):
        here = Path(__file__).resolve().parent
        evidence = json.loads((here / "implementation.json").read_bytes())
        self.assertFalse(evidence["physicalBoardTested"])
        self.assertEqual(evidence["records"], COUNT)
        self.assertEqual(evidence["uartHeader"], HEADER.decode())
        self.assertGreaterEqual(evidence["estimatedClockMHz"], 12)
        for name, digest in evidence["sources"].items():
            raw = (here.parent / name).read_bytes().replace(b"\r\n", b"\n")
            self.assertEqual(hashlib.sha256(raw).hexdigest(), digest, name)

    def test_corruption_at_last_sample(self):
        damaged = bytearray(self.frame)
        damaged[-1] ^= 1
        with self.assertRaisesRegex(ValueError, f"Record {COUNT-1}:"):
            compare(self.frame, damaged)

    def test_misaligned_wrong_project_or_truncated(self):
        for bad in (b"", self.frame[:-1], b"x"+self.frame, b"x"+self.frame[1:], self.frame*2):
            with self.assertRaises(ValueError):
                compare(self.frame, bad)
            with self.assertRaises(ValueError):
                compare(bad, self.frame)


if __name__ == "__main__":
    unittest.main()
