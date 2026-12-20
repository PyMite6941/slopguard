"""Rules that turn registry facts into warnings.

Each rule looks at one PackageInfo and returns a Finding or None.
Adding a new rule later (look-alike names, low downloads) means adding one function to RULES.
"""
from dataclasses import dataclass
from datetime import datetime, timezone

NEW_PACKAGE_DAYS = 30  # younger than this = suspicious


@dataclass
class Finding:
    package: str
    level: str     # "HIGH", "MEDIUM" or "INFO"
    rule: str
    message: str


def rule_missing(info, now):
    if info.error:
        return Finding(info.name, "INFO", "unreachable", f"Could not check the registry: {info.error}")
    if not info.exists:
        return Finding(info.name, "HIGH", "missing",
                       f"'{info.name}' does not exist on {info.ecosystem}. It may be a name an AI made up. "
                       "Anyone could register it later with harmful code.")
    return None


def rule_too_new(info, now):
    if not info.exists or info.created is None:
        return None
    age_days = (now - info.created).days
    if age_days < NEW_PACKAGE_DAYS:
        return Finding(info.name, "MEDIUM", "too_new",
                       f"'{info.name}' was first published {age_days} day(s) ago. "
                       "Brand-new packages are a common trick; check who made it.")
    return None


RULES = [rule_missing, rule_too_new]


def run_checks(infos, now=None):
    now = now or datetime.now(timezone.utc)
    findings = []
    for info in infos:
        for rule in RULES:
            finding = rule(info, now)
            if finding:
                findings.append(finding)
    return findings
