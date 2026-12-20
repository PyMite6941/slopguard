# SlopGuard

SlopGuard checks your dependency files for packages that are fake or suspicious before you install them. It reads both **npm** (`package.json`) and **PyPI** (`requirements.txt`).

AI coding assistants sometimes suggest package names that don't exist. Attackers watch for those names, publish packages under them, and wait for people to install them. This trick is called **slopsquatting**. SlopGuard catches it.

## What it checks
- **Missing (HIGH):** the package doesn't exist on npm or PyPI.
- **Too new (MEDIUM):** the package's first version is less than 30 days old.

## Run it
```
npx @pymite6941/slopguard package.json requirements.txt
npx @pymite6941/slopguard --json package.json
```
Node 18 or newer. Zero dependencies.
Exit code 1 when any HIGH warning is found, so a CI job can fail on it.

## Develop
```
npm test        # 11 offline tests
npm run demo    # runs against examples/ (2 planted fake packages)
```
The original Python version is in `python/` for reference.

## Built for GenHacks
Track: AI, Agentic Systems, Cybersecurity, and Dev Tools.

AI tools used: Claude helped write the day 1 code (Python and the JavaScript port) and tests. Keep this list up to date; GenHacks asks you to list AI tools in the project description.
