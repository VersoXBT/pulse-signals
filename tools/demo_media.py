"""Create small silent WebM previews from the 72 frames bundled with each effect."""

import argparse
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def encode(source, destination):
    # The extension draws 9 columns of 432x162 frames. The site shows one
    # animation in a 97 px row. Keep transparency and two seconds of motion.
    filters = r"crop=432:162:mod(n\,9)*432:floor(n/9)*162,fps=24,scale=256:96:flags=lanczos"
    subprocess.run([
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-loop", "1",
        "-framerate", "36", "-i", str(source), "-vf", filters, "-frames:v", "48",
        "-an", "-map_metadata", "-1", "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p",
        "-threads", "3", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2",
        "-auto-alt-ref", "0", "-g", "48", "-crf", "35", "-b:v", "0",
        "-fflags", "+bitexact", "-flags:v", "+bitexact", str(destination)
    ], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "demo" / "clips")
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    for sheet in sorted((ROOT / "extension" / "art").glob("*.webp")):
        encode(sheet, args.out / (sheet.stem + ".webm"))
