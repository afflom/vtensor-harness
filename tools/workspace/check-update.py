"""A qualified local build converges to the public release exactly once."""
from hashlib import sha256
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

spec = spec_from_file_location("updater", Path(__file__).parents[2] / "native/systemd/update.py")
service = module_from_spec(spec)
spec.loader.exec_module(service)


class Promotion(unittest.TestCase):
    def test_same_version_requires_matching_provenance(self):
        with TemporaryDirectory() as tmp:
            service.HERE = Path(tmp)
            binary = service.HERE / "prism"
            binary.write_bytes(b"local")
            marker = service.HERE / "candidate.sha256"
            public = {"digest": "sha256:" + sha256(b"public").hexdigest()}
            current = (1, 0, 1)
            self.assertFalse(service.promotion(binary, current, "v1.0.1", public))
            marker.write_text(sha256(b"local").hexdigest())
            self.assertFalse(service.promotion(binary, current, "v1.0.0", public))
            self.assertTrue(service.promotion(binary, current, "v1.0.1", public))
            self.assertTrue(marker.exists())
            binary.write_bytes(b"different")
            self.assertFalse(service.promotion(binary, current, "v1.0.1", public))
            self.assertFalse(marker.exists())
            self.assertTrue(service.promotion(binary, current, "v1.0.2", public))
            binary.write_bytes(b"public")
            marker.write_text(sha256(b"public").hexdigest())
            self.assertFalse(service.promotion(binary, current, "v1.0.1", public))
            self.assertFalse(marker.exists())


if __name__ == "__main__":
    unittest.main()
