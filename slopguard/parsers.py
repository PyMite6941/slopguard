"""Read dependency files and pull out package names.

Two file types for day 1:
  - requirements.txt  (Python, PyPI)
  - package.json      (JavaScript, npm)
"""
import json
import re
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Dependency:
    name: str        # the package name as written
    ecosystem: str   # "pypi" or "npm"
    source: str      # which file it came from
    line: int        # line number (0 when the format has no lines, like JSON)


# A requirement line starts with the package name. Everything after the name
# (versions like ==1.2, extras like [security], markers like ; python_version)
# is cut off by this pattern.
_REQ_NAME = re.compile(r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)")


def parse_requirements(path):
    deps = []
    text = Path(path).read_text(encoding="utf-8")
    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.split("#", 1)[0].strip()          # drop comments
        if not line or line.startswith("-"):         # skip blanks and options like -r, -e
            continue
        if "://" in line or line.startswith((".", "/")):  # skip URLs and local paths
            continue
        match = _REQ_NAME.match(line)
        if match:
            deps.append(Dependency(match.group(1), "pypi", str(path), number))
    return deps


def parse_package_json(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    deps = []
    for section in ("dependencies", "devDependencies", "optionalDependencies", "peerDependencies"):
        for name in data.get(section, {}) or {}:
            deps.append(Dependency(name, "npm", str(path), 0))
    return deps


def parse_file(path):
    """Pick the right parser from the file name."""
    name = Path(path).name.lower()
    if name == "package.json":
        return parse_package_json(path)
    if name.endswith(".txt"):
        return parse_requirements(path)
    raise ValueError(f"Don't know how to read {path} (expected requirements*.txt or package.json)")
