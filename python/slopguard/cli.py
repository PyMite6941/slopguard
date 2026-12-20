"""Command line: python -m slopguard requirements.txt package.json"""
import argparse
import sys

from . import __version__
from .checks import run_checks
from .parsers import parse_file
from .registry import lookup

ICONS = {"HIGH": "[HIGH]  ", "MEDIUM": "[MEDIUM]", "INFO": "[INFO]  "}


def main(argv=None):
    parser = argparse.ArgumentParser(prog="slopguard", description="Flag fake or brand-new packages in dependency files.")
    parser.add_argument("files", nargs="+", help="requirements.txt or package.json files")
    parser.add_argument("--version", action="version", version=f"slopguard {__version__}")
    args = parser.parse_args(argv)

    deps = []
    for path in args.files:
        deps.extend(parse_file(path))
    print(f"Checking {len(deps)} package(s)...")

    infos = [lookup(d.name, d.ecosystem) for d in deps]
    findings = run_checks(infos)

    if not findings:
        print("All packages look fine.")
        return 0
    for f in findings:
        print(f"{ICONS[f.level]} {f.message}")
    high = sum(f.level == "HIGH" for f in findings)
    print(f"\n{len(findings)} warning(s), {high} high.")
    return 1 if high else 0   # exit code 1 lets a GitHub Action fail the check


if __name__ == "__main__":
    sys.exit(main())
