"""Build the public ZIP from the reviewed extension tree. Python 3.10+."""

import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "extension"
RUNTIME = """
manifest.json popup.html offscreen.html popup.css signal.css cards.css
art.js audio.js background.js badge.js bridge.js card-history.js card-meta.js
cards.js group-feed.js messages.js offscreen.js picker.js placement.js
popup.js pulse.js quote-icons.js settings.js updates.js wallets.js
icons/16.png icons/32.png icons/48.png icons/128.png icons/brand.svg
""".split()
ART = """bear blast bolt bull catflight coins confetti dirt fireworks flame frost glitch
meteor mimic phoenix player portal saucer sevens singularity slash stone whale""".split()
CUES = """aurora blade chest crystal dragon flight foreman-en gravity impact jackpot
knock koto rewind sonar thunder warp worker-en""".split()

# These 17 fixed identifiers map public quote assets to icons in cards.js.
# A new address anywhere else in the shipment requires a manual review.
QUOTES_DIGEST = (
    "eed3e1e8d64d1ad5199e506d36946553"
    "9c90e9ec9b56ce69e522c32c2e481dd5"
)
ADDRESS = re.compile(r"(?<!\w)(?:[1-9A-HJ-NP-Za-km-z]{32,100}|0x[0-9a-fA-F]{40})(?!\w)")
SENSITIVE = re.compile(
    r"(?<![a-f0-9])(?:0x)?[a-f0-9]{64}(?![a-f0-9])"
    r"|\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*\]"
    r"|(?:[a-z]:[/\\]users[/\\]|/users/|/home/)[\w.-]+[/\\]"
    r"|-----BEGIN [\w ]*PRIVATE KEY-----",
    re.I,
)


def audit(paths):
    for name, path in paths.items():
        if path.suffix in {".mp3", ".webp", ".png"}:
            continue
        text = path.read_text("utf-8")
        addresses = sorted(ADDRESS.findall(text))
        if name == "cards.js":
            digest = hashlib.sha256("\n".join(addresses).encode()).hexdigest()
            if len(addresses) != 17 or digest != QUOTES_DIGEST:
                raise ValueError("Review quote address changes in cards.js")
        elif addresses:
            raise ValueError(f"Unexpected address-like value in {name}")
        if SENSITIVE.search(text):
            raise ValueError(f"Potential sensitive value in {name}")


def inputs():
    files = set(RUNTIME)
    files.update(f"art/{item}.webp" for item in ART)
    files.update(f"sounds/{item}.mp3" for item in CUES)
    files.update(f"_locales/{lang}/messages.json" for lang in ("en", "de", "fr", "ru"))
    actual = {p.relative_to(EXT).as_posix() for p in EXT.rglob("*")
              if p.is_file() and "_metadata" not in p.parts}
    if files != actual:
        raise ValueError(f"Unexpected or missing extension files: {sorted(files ^ actual)}")
    paths = {name: EXT / name for name in sorted(files)}
    for name in ("README.md", "PRIVACY.md"):
        paths[name] = ROOT / name
    for path in paths.values():
        if path.is_symlink() or path.resolve() != path:
            raise ValueError(f"Expected a regular tracked file: {path.name}")
    return paths


def build():
    paths = inputs()
    audit(paths)
    manifest = json.loads(paths["manifest.json"].read_bytes())
    version = manifest["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected a numeric three-part version")
    settings = paths["settings.js"].read_text("utf-8")
    if f'const version = "{version}"' not in settings:
        raise ValueError("Bump both the manifest and the runtime version")
    if set(re.findall(r'file: "([^"]+)"', settings)) != {s + ".mp3" for s in CUES}:
        raise ValueError("The sound catalogue does not match the reviewed files")
    if set(manifest["permissions"]) != {"storage", "offscreen", "sidePanel"} or any(
        k in manifest for k in ("host_permissions", "optional_host_permissions", "update_url")
    ):
        raise ValueError("Review any permission changes before releasing")
    if any(entry["matches"] != ["https://axiom.trade/*"] for entry in manifest["content_scripts"]):
        raise ValueError("Unexpected content script scope")

    out = ROOT / "dist"
    out.mkdir(exist_ok=True)
    package = out / f"axiom-pulse-signals-public-{version}.zip"
    # Constant metadata and stored bytes make builds independent of the OS,
    # local paths, file modification times and the installed zlib version.
    with ZipFile(package, "w") as archive:
        for name, path in paths.items():
            entry = ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, path.read_bytes())
    with ZipFile(package) as archive:
        if archive.testzip() is not None or any(archive.read(k) != p.read_bytes() for k, p in paths.items()):
            raise ValueError("Archive verification failed")
    digest = hashlib.sha256(package.read_bytes()).hexdigest()
    line = f"{digest}  {package.name}\n"
    (out / "SHA256SUMS.txt").write_text(line, encoding="ascii", newline="\n")
    print(line, end="")


if __name__ == "__main__":
    build()
