# SlopGuard

SlopGuard checks your dependency files for packages that are fake or suspicious before you install them.

AI coding assistants sometimes suggest package names that don't exist. Attackers watch for those names, publish packages under them, and wait for people to install them. This trick is called **slopsquatting**. SlopGuard catches it.

## What it checks (day 1)
- **Missing (HIGH):** the package doesn't exist on PyPI or npm.
- **Too new (MEDIUM):** the package's first version is less than 30 days old.

## Run it
```
python -m slopguard requirements.txt package.json
```
No installs needed: it uses only Python's standard library (Python 3.9+).
The exit code is 1 when any HIGH warning is found, so a CI job can fail on it.

## Tests
```
python -m unittest discover tests
```

## Built for GenHacks
Track: AI, Agentic Systems, Cybersecurity, and Dev Tools.

AI tools used: Claude helped write the day 1 starter code and tests. (Keep this list up to date; GenHacks asks you to list AI tools in the project description.)
