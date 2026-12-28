"""Fetch published GitHub release assets for the installed user service."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent


def fetch(url, output=None):
    args = ["curl", "--fail", "--silent", "--show-error", "--location",
            "--proto", "=https", "--proto-redir", "=https", url]
    if output is None:
        return subprocess.check_output(args)
    subprocess.run(args, stdout=output, check=True)


def version(tag):
    match = re.fullmatch(r"v(\d+)\.(\d+)\.(\d+)", tag)
    if not match:
        raise ValueError("Unknown Prism version " + tag)
    return tuple(map(int, match.groups()))


def identity(binary):
    result = subprocess.check_output([binary, "--version"], text=True)
    title, number, model = result.strip().rsplit(" ", 2)
    if title.casefold() != binary.name or not re.fullmatch(r"blake3:[0-9a-f]{64}", model):
        raise ValueError(f"Unexpected executable identity at {binary}")
    return version("v" + number), model


def newest(releases, name):
    # GitHub's /latest omits the prereleases used for this distribution.
    versions = {}
    for release in releases:
        tag = release["tag_name"]
        if release["draft"] or not release["published_at"] or not re.fullmatch(r"v\d+\.\d+\.\d+", tag):
            continue
        assets = {a["name"]: a for a in release["assets"] if a["state"] == "uploaded"}
        if name in assets and name + ".sha256" in assets:
            versions[version(tag)] = (tag, assets)
    if not versions:
        raise RuntimeError("No published Prism release with both assets")
    return versions[max(versions)]


def check(data, asset):
    digest = hashlib.sha256(data).hexdigest()
    if len(data) != asset["size"] or asset["digest"] != "sha256:" + digest:
        raise ValueError("GitHub asset digest mismatch")
    return digest


def install(binary, distribution, tag, assets):
    name = binary.name
    base = distribution + tag + "/"
    checksum = fetch(base + name + ".sha256")
    check(checksum, assets[name + ".sha256"])
    asset = assets[name]
    # Stage on the same filesystem. No failed download replaces the executable.
    with tempfile.TemporaryDirectory(dir=binary.parent) as directory:
        candidate = Path(directory) / name
        with candidate.open("xb") as out:
            fetch(base + name, out)
            out.flush()
            os.fsync(out.fileno())
        with candidate.open("rb") as source:
            digest = hashlib.file_digest(source, "sha256").hexdigest()
        if (checksum.decode().split() != [digest, name] or
                asset["digest"] != "sha256:" + digest or candidate.stat().st_size != asset["size"]):
            raise ValueError("Prism executable size or checksum mismatch")
        candidate.chmod(0o755)
        release, model = identity(candidate)
        if release != version(tag):
            raise ValueError("Prism version mismatch")
        proof = json.loads(subprocess.check_output([candidate, "--verify"]))
        if proof["modelKappa"] != model or proof["model"] != name:
            raise ValueError("Prism runtime verification failed")
        os.replace(candidate, binary)


def published(config):
    name, distribution = config["name"], config["distribution"]
    path = urlsplit(distribution)
    match = re.fullmatch(r"/([\w.-]+/[\w.-]+)/releases/download/", path.path)
    if not match or path.scheme != "https" or path.netloc != "github.com" or path.query or path.fragment:
        raise ValueError("Expected GitHub Releases")
    releases = json.loads(fetch("https://api.github.com/repos/" + match[1] + "/releases"))
    return newest(releases, name)


def reconcile(config, binary):
    # Leave intentional stops alone. Don't interrupt a live or queued chat.
    ctl = ["systemctl", "--user"]
    unit = config["name"] + ".service"
    pid = int(subprocess.check_output(ctl + ["show", "-p", "MainPID", "--value", unit]))
    if not pid:
        return
    def idle():
        try:
            state = json.loads(subprocess.check_output(
                ["curl", "--noproxy", "*", "-fs", config["health"]]))
        except subprocess.CalledProcessError as error:
            if error.returncode == 7:  # CURLE_COULDNT_CONNECT during verification
                return False
            raise
        return state["model"] == config["name"] and not state["busy"] and not state["queued"]

    if not idle():
        return
    if os.path.samefile(binary, f"/proc/{pid}/exe"):
        # A cancelled HTTP stream can leave a large batch in the private
        # provider. Only reconcile a discrepancy with an idle public API.
        metrics = subprocess.check_output(["curl", "--noproxy", "*", "-fsS", config["metrics"]], text=True)
        processing = [float(s.split()[1]) for s in metrics.splitlines()
                      if s.startswith("llamacpp:requests_processing ")]
        if not any(processing) or not idle():
            return
        print("Draining abandoned inference after client disconnect")
    else:
        print("Activating the verified release")
    subprocess.run(ctl + ["reload", unit], check=True)


def update(config):
    name, distribution = config["name"], config["distribution"]
    binary = Path.home() / ".local/bin" / name
    reconcile(config, binary)
    tag, assets = published(config)
    current, _ = identity(binary)
    if version(tag) > current:
        install(binary, distribution, tag, assets)
        print("Installed", tag, flush=True)
        reconcile(config, binary)
    else:
        print("Installed version is current. Most recent published release:", tag)


if __name__ == "__main__":
    update(json.loads((HERE / "release.json").read_text()))
