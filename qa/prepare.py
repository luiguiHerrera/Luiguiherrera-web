"""Rebuild the two Git trees from a public base, omitting unrelated test and documentation bodies."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

qa = Path(__file__).resolve().parent
repo, work, receipt = (Path(arg).resolve() for arg in sys.argv[1:])
recipe = json.loads((qa / "views.json").read_text())
def git(*args, cwd=repo, data=None, env=None):
    return subprocess.check_output(["git", *args], cwd=cwd, input=data, env=env)

assert git("rev-parse", "HEAD").decode().strip() == recipe["base"]
work.mkdir(parents=True, exist_ok=True)
for label, view in recipe["views"].items():
    patch = (qa / (label + ".patch")).read_bytes()
    assert hashlib.sha256(patch).hexdigest() == view["diffSha256"]
    folder = work / label
    git("worktree", "add", "--quiet", "--detach", str(folder), recipe["base"])
    git("apply", "--index", "-", cwd=folder, data=patch)
    if label == "candidate":
        (folder / "node_modules").symlink_to(repo / "node_modules", target_is_directory=True)
        subprocess.run(["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--experimental-strip-types",
                        "--import", "./scripts/trends-test-register.mjs", "scripts/prepare-bundled-price-projection.mts",
                        str(receipt), "--write"], cwd=folder, check=True)
        git("add", "--", recipe["projection"], "lib/dashboard/price-projection-admission.json", cwd=folder)
    for name, (mode, oid) in view["changed"].items():
        if name in view["excluded"]:
            # The object ID binds the original tree. Its bytes are unnecessary for browser qualification.
            git("update-index", "--add", "--cacheinfo", mode, oid, name, cwd=folder)
        else:
            assert git("rev-parse", ":"+name, cwd=folder).decode().strip() == oid, name
    tree = git("write-tree", "--missing-ok", cwd=folder).decode().strip()
    assert tree == view["tree"], label
    # Export all exact candidate bytes, apart from the listed offline-only paths.
    args = ["archive", tree, "--", ".", *[":(exclude,literal)"+p for p in view["excluded"]]]
    archive = work / (view["commit"] + ".tar")
    with archive.open("wb") as target:
        subprocess.run(["git", *args], cwd=folder, stdout=target, check=True)
    print(label, view["commit"], tree, "verified", flush=True)
