"""Ask the package registries about a package.

Uses only Python's standard library (urllib), so there is nothing to install.

  PyPI: https://pypi.org/pypi/<name>/json      -> 404 means the package does not exist
  npm:  https://registry.npmjs.org/<name>      -> 404 means the package does not exist
"""
import json
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime
from typing import Optional

USER_AGENT = "slopguard/0.1 (package safety checker)"
TIMEOUT = 10  # seconds


@dataclass
class PackageInfo:
    name: str
    ecosystem: str
    exists: bool
    created: Optional[datetime] = None   # when the very first version was published
    error: Optional[str] = None          # set when we could not reach the registry


def _get_json(url):
    """Return (status_code, parsed_json_or_None)."""
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as err:
        return err.code, None


def _parse_time(text):
    # Registries use ISO 8601 like "2019-03-01T12:00:00.123Z"
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def pypi_created(data):
    """Oldest upload time across every release file of a PyPI package."""
    times = [
        _parse_time(f["upload_time_iso_8601"])
        for files in data.get("releases", {}).values()
        for f in files
        if f.get("upload_time_iso_8601")
    ]
    return min(times) if times else None


def npm_created(data):
    created = data.get("time", {}).get("created")
    return _parse_time(created) if created else None


def lookup(name, ecosystem):
    if ecosystem == "pypi":
        url = f"https://pypi.org/pypi/{urllib.parse.quote(name)}/json"
        read_created = pypi_created
    elif ecosystem == "npm":
        # Scoped names like @types/node keep the @ but encode the slash.
        url = "https://registry.npmjs.org/" + urllib.parse.quote(name, safe="@")
        read_created = npm_created
    else:
        raise ValueError(f"Unknown ecosystem: {ecosystem}")

    try:
        status, data = _get_json(url)
    except (urllib.error.URLError, TimeoutError) as err:
        return PackageInfo(name, ecosystem, exists=False, error=str(err))

    if status == 404:
        return PackageInfo(name, ecosystem, exists=False)
    if status != 200 or data is None:
        return PackageInfo(name, ecosystem, exists=False, error=f"HTTP {status}")
    return PackageInfo(name, ecosystem, exists=True, created=read_created(data))
