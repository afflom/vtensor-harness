"""Run the fresh-row test from trusted Linux build trees in both orders."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time


def measure(root):
    # wait4 attributes CPU and faults to the driver and the workers it reaps.
    # Keep stderr visible and use an anonymous file so output cannot block.
    with tempfile.TemporaryFile() as output:
        start = time.monotonic_ns()
        with subprocess.Popen(["node", "tools/check-row.mjs"], cwd=root, stdout=output) as child:
            _, status, usage = os.wait4(child.pid, 0)
            child.returncode = os.waitstatus_to_exitcode(status)
            if child.returncode:
                raise subprocess.CalledProcessError(child.returncode, child.args)
        elapsed = time.monotonic_ns() - start
        output.seek(0)
        result = json.load(output)
    model = json.loads((root / "prism/harness-model.json").read_bytes())["modelKappa"]
    if result["modelKappa"] != model or not result["correctFirst"] or result["cached"] != 0:
        raise ValueError("Unbound, incorrect or cached observation")
    return {"trial": result, "process": {
        "elapsedNs": elapsed, "userSeconds": usage.ru_utime, "systemSeconds": usage.ru_stime,
        "majorFaults": usage.ru_majflt, "maxRssKiB": usage.ru_maxrss,
        "inputBlocks": usage.ru_inblock, "outputBlocks": usage.ru_oublock,
        "voluntarySwitches": usage.ru_nvcsw, "involuntarySwitches": usage.ru_nivcsw,
    }}


def compare(roots):
    result = []
    for root in [*roots, *reversed(roots)]:
        sample = measure(root)
        for key in ("request", "weights", "fresh", "scores", "first", "expected"):
            if result and result[0]["trial"][key] != sample["trial"][key]:
                raise ValueError("Incomparable observations for " + key)
        result.append(sample)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trees", type=Path, nargs="+", help="trusted prepared build directory")
    print(json.dumps(compare(parser.parse_args().trees), indent=2))
