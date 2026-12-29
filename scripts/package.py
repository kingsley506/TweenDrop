"""Build the static site and the three downloadable ZIPs from a Git checkout.

Run npm run build first. Only tracked paths in extension/ and skills/tweendrop/
are eligible for packaging, alongside the offline HTML and the license.
"""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist"
STUDIO = "https://kingsley506.github.io/TweenDrop/"
META = f"""<meta property="og:title" content="TweenDrop · Motion to code">
  <meta property="og:description" content="Track a screen recording, apply its motion to your component, and verify the replay. Local processing, ready for AI coding assistants.">
  <meta property="og:type" content="website">
  <meta property="og:image" content="{STUDIO}preview.png">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="{STUDIO}preview.png">
  """


def tracked(folder):
    names = subprocess.check_output(["git", "ls-files", "-z", "--", folder])
    files = [Path(os.fsdecode(s)) for s in names.split(b"\0") if s]
    if not files:
        raise RuntimeError(f"Missing tracked files in {folder}. Run from a Git checkout.")
    return files


def bundle(name, items):
    dest = OUT / f"TweenDrop-{name}.zip"
    with zipfile.ZipFile(dest, "w") as archive:
        for src, arcname in items:
            if src.is_symlink() or not src.is_file() or ROOT not in src.resolve().parents:
                raise ValueError(f"Invalid input: {src}")
            if arcname.startswith("/") or ".." in Path(arcname).parts:
                raise ValueError(f"Unsafe zip path: {arcname}")
            entry = zipfile.ZipInfo(arcname, (2026, 12, 29, 16, 0, 0))
            entry.create_system = 3
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.external_attr = (0o100755 if src.suffix == ".mjs" else 0o100644) << 16
            archive.writestr(entry, src.read_bytes())
    with zipfile.ZipFile(dest) as archive:
        if archive.testzip() or len(set(archive.namelist())) != len(items):
            raise RuntimeError(f"Invalid ZIP: {dest}")
    return hashlib.sha256(dest.read_bytes()).hexdigest() + "  " + dest.name + "\n"


def main():
    os.chdir(ROOT)
    OUT.mkdir(exist_ok=True)
    package = json.loads(Path("package.json").read_bytes())
    manifest = json.loads(Path("extension/manifest.json").read_bytes())
    if package["version"] != manifest["version"]:
        raise ValueError("Extension and CLI versions must agree.")
    if OUT.is_symlink() or any(p.is_symlink() for p in OUT.iterdir()):
        raise ValueError("Use a plain dist directory.")
    license_file = Path("LICENSE")
    html = Path("TweenDrop.html")
    chrome = [(p, "TweenDrop/" + p.relative_to("extension").as_posix()) for p in tracked("extension")]
    skill = [(p, p.relative_to("skills").as_posix()) for p in tracked("skills/tweendrop")]
    hashes = [
        bundle("Chrome", chrome + [(license_file, "TweenDrop/LICENSE")]),
        bundle("Offline", [(html, html.name), (license_file, "LICENSE")]),
        bundle("Skill", skill + [(license_file, "tweendrop/LICENSE")]),
    ]
    page = html.read_bytes().replace(b"<title>", META.encode() + b"<title>", 1)
    (OUT / "index.html").write_bytes(page)
    (OUT / "preview.png").write_bytes(Path("docs/preview.png").read_bytes())
    (OUT / "LICENSE").write_bytes(license_file.read_bytes())
    (OUT / ".nojekyll").write_bytes(b"")
    (OUT / "SHA256SUMS").write_bytes("".join(hashes).encode())
    print(f"TweenDrop {package['version']} in dist/")
    print("".join(hashes), end="")


if __name__ == "__main__":
    main()
