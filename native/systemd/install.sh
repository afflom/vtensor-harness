#!/usr/bin/env bash
# Install the newest complete release from the distribution bound by the checkout.
set -euo pipefail
cd "$(dirname "$0")/../.."
name=$(python3 -I -c 'import json; print(json.load(open("prism/harness-model.json"))["facets"]["desiredState"]["identity"]["name"])')
dest="$HOME/.local/bin"
lib="$HOME/.local/lib/$name"
units="$HOME/.config/systemd/user"
install -d "$dest" "$lib" "$units"
python3 -IB - "$dest" "$lib" <<'PY'
import json, pathlib, sys
from importlib.util import module_from_spec, spec_from_file_location
spec = spec_from_file_location("updates", "native/systemd/update.py")
updates = module_from_spec(spec)
spec.loader.exec_module(updates)
graph = json.loads(pathlib.Path("prism/harness-model.json").read_text())
facets = graph["facets"]
identity = facets["desiredState"]["identity"]
api = facets["api"]["native"]
name = identity["name"]
settings = {"name":name, "distribution":identity["distribution"],
            **{k:f"http://{api['host']}:{api['port']}{api['routes'][k]}" for k in ("health","metrics")}}
binary = pathlib.Path(sys.argv[1]) / name
if not binary.exists():
    tag, assets = updates.published(settings)
    updates.install(binary, settings["distribution"], tag, assets)
else:
    if binary.is_symlink() or not binary.is_file():
        raise SystemExit(f"Expected a regular executable at {binary}")
    updates.identity(binary)
(pathlib.Path(sys.argv[2])/"release.json").write_text(json.dumps(settings))
PY
install -m 0644 native/systemd/update.py "$lib/update.py"
install -m 0644 native/systemd/*.service native/systemd/*.timer "$units"
systemctl --user daemon-reload
systemctl --user enable --now "$name.service" "$name-update.timer"
systemctl --user start --no-block "$name-update.service"
