"""Offline tests: no internet needed. Run with  python -m unittest discover tests"""
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from slopguard.checks import run_checks
from slopguard.parsers import parse_package_json, parse_requirements
from slopguard.registry import PackageInfo, npm_created, pypi_created

EXAMPLES = Path(__file__).resolve().parent.parent.parent / "examples"
NOW = datetime(2026, 12, 20, tzinfo=timezone.utc)


class ParserTests(unittest.TestCase):
    def test_requirements_names_only(self):
        names = [d.name for d in parse_requirements(EXAMPLES / "requirements.txt")]
        self.assertEqual(names, ["requests", "flask", "fastjson-secure-utils"])

    def test_package_json_all_sections(self):
        names = [d.name for d in parse_package_json(EXAMPLES / "package.json")]
        self.assertEqual(names, ["express", "@types/node", "react-hooks-super-helper-ai"])


class RegistryParsingTests(unittest.TestCase):
    def test_pypi_oldest_upload(self):
        data = {"releases": {
            "2.0": [{"upload_time_iso_8601": "2021-01-01T00:00:00.000Z"}],
            "1.0": [{"upload_time_iso_8601": "2015-06-01T00:00:00.000Z"}],
            "0.0": [],
        }}
        self.assertEqual(pypi_created(data).year, 2015)

    def test_npm_created(self):
        self.assertEqual(npm_created({"time": {"created": "2010-11-02T10:00:00.000Z"}}).year, 2010)


class CheckTests(unittest.TestCase):
    def test_missing_is_high(self):
        findings = run_checks([PackageInfo("fake-pkg", "pypi", exists=False)], NOW)
        self.assertEqual([(f.rule, f.level) for f in findings], [("missing", "HIGH")])

    def test_new_package_is_medium(self):
        info = PackageInfo("brand-new", "npm", exists=True, created=NOW - timedelta(days=3))
        self.assertEqual([f.rule for f in run_checks([info], NOW)], ["too_new"])

    def test_old_package_is_fine(self):
        info = PackageInfo("requests", "pypi", exists=True, created=NOW - timedelta(days=4000))
        self.assertEqual(run_checks([info], NOW), [])

    def test_unreachable_is_info(self):
        info = PackageInfo("x", "pypi", exists=False, error="timed out")
        self.assertEqual([f.level for f in run_checks([info], NOW)], ["INFO"])


if __name__ == "__main__":
    unittest.main()
