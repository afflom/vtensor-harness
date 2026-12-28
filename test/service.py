"""Release selection, atomic replacement and service drain checks."""
from hashlib import sha256
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

spec = spec_from_file_location("updater", Path(__file__).parents[1] / "native/systemd/update.py")
updater = module_from_spec(spec)
spec.loader.exec_module(updater)
spec = spec_from_file_location("observer", Path(__file__).parents[1] / "tools/observe-service.py")
observer = module_from_spec(spec)
spec.loader.exec_module(observer)
name = "prism"


def asset(label, content):
    return dict(name=label, state="uploaded", size=len(content), digest="sha256:" + sha256(content).hexdigest())


class Service(unittest.TestCase):
    def setUp(self):
        self.exe = b"test executable"
        self.checksum = (sha256(self.exe).hexdigest() + "  " + name + "\n").encode()
        self.assets = {name: asset(name, self.exe), name+".sha256": asset(name+".sha256", self.checksum)}

    def test_accounting_retains_departed_workers_without_double_counting_shared_pages(self):
        with TemporaryDirectory() as tmp:
            group = Path(tmp)
            (group / "cgroup.procs").write_text("11\n12\n13\n")
            (group / "cpu.stat").write_text("usage_usec 9000000\n")
            (group / "memory.current").write_text("37000\n")
            (group / "memory.stat").write_text("anon 2000\nfile 30000\npgmajfault 7\n")
            samples = [dict(pssBytes=8000, VmRSS=17000), ProcessLookupError(),
                       dict(pssBytes=9000, VmRSS=17000)]
            with patch.object(observer, "sample", side_effect=samples):
                state = observer.snapshot(group)
            self.assertEqual(state["departedDuringSample"], 1)
            self.assertEqual(state["pssBytes"], 17000)
            self.assertEqual(state["service"]["cpuMicros"], 9000000)
            self.assertEqual(state["service"]["chargedBytes"], 37000)
            self.assertEqual(state["service"]["majorFaults"], 7)
            with patch.object(observer, "sample", side_effect=PermissionError()):
                self.assertRaises(PermissionError, observer.snapshot, group)

    def test_executable_identity(self):
        digest = "blake3:" + "a" * 64
        with patch.object(updater.subprocess, "check_output") as run:
            run.return_value = f"Prism 1.2.3 {digest}\n"
            self.assertEqual(updater.identity(Path(name)), ((1, 2, 3), digest))
            run.return_value = f"Other 1.2.3 {digest}\n"
            self.assertRaises(ValueError, updater.identity, Path(name))

    def test_release_order(self):
        def release(tag, draft=False, missing=False):
            return dict(draft=draft, prerelease=True, tag_name=tag, published_at="now",
                        assets=[] if missing else list(self.assets.values()))
        tag, _ = updater.newest([release("v1.9.1"), release("v1.10.0"), release("v1.11.0", missing=True),
                                 release("v2.0.0", draft=True)], name)
        self.assertEqual(tag, "v1.10.0")

    def test_integrity_and_promotion(self):
        def fetch(url, out=None):
            if out is None:
                return self.checksum
            out.write(self.exe)
        with TemporaryDirectory() as tmp, patch.object(updater, "fetch", fetch), \
             patch.object(updater, "identity", return_value=((1,2,3), "fixture")), \
             patch.object(updater.subprocess, "check_output") as verify:
            target = Path(tmp)/name
            target.write_bytes(b"original")
            install = lambda: updater.install(target, "https://example.org/", "v1.2.3", self.assets)
            valid = self.exe
            self.exe += b"corrupt"
            self.assertRaises(ValueError, install)
            self.assertEqual(target.read_bytes(), b"original")
            verify.assert_not_called()
            self.exe = valid
            verify.return_value = b'{"model":"prism","modelKappa":"other"}'
            self.assertRaises(ValueError, install)
            self.assertEqual(target.read_bytes(), b"original")
            verify.return_value = b'{"model":"prism","modelKappa":"fixture"}'
            install()
            self.assertEqual(target.read_bytes(), valid)

    def test_reload_requires_an_idle_queue(self):
        config = dict(name=name, health="health", metrics="metrics")
        idle = b'{"model":"prism","busy":false,"queued":0}'
        queued = b'{"model":"prism","busy":false,"queued":1}'
        active = b'{"model":"prism","busy":true,"queued":0}'
        work = 'llamacpp:requests_processing 1\n'
        for same, replies, reload in [
            (True, [b"0"], False),
            (False, [b"1", active], False),
            (False, [b"1", queued], False),
            (False, [b"1", idle], True),
            (True, [b"1", idle, "llamacpp:requests_processing 0\n"], False),
            (True, [b"1", idle, work, active], False),
            (True, [b"1", idle, work, idle], True),
        ]:
            with patch.object(updater.subprocess,"check_output",side_effect=replies), \
                 patch.object(updater.os.path,"samefile",return_value=same), \
                 patch.object(updater.subprocess,"run") as run:
                updater.reconcile(config, Path(name))
                self.assertEqual(run.called, reload)
                if reload:
                    run.assert_called_once_with(["systemctl","--user","reload",name+".service"],check=True)


if __name__ == "__main__":
    unittest.main()
