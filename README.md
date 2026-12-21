# SlopGuard

SlopGuard checks your dependency files for packages that are fake or suspicious before you install them. It reads both **npm** (`package.json`) and **PyPI** (`requirements.txt`).

AI coding assistants sometimes suggest package names that don't exist. Attackers watch for those names, publish packages under them, and wait for people to install them. This trick is called **slopsquatting**. SlopGuard catches it.

## What it checks
- **Missing (HIGH):** the package doesn't exist on npm or PyPI.
- **Too new (MEDIUM):** the package's first version is less than 30 days old.

## AI image check
```
npx @pymite6941/slopguard image photo.jpg art.png
```
Reads the data hidden inside PNG, JPEG and WebP files and gives a verdict:
- **HIGH:** an IPTC "AI-generated" label, Content Credentials (C2PA) that name an AI tool, Stable Diffusion or ComfyUI settings saved in the file, or an AI tool name in the Software field.
- **LOW:** a picture size AI tools often output (like 1024x1024).
- **INFO:** camera details, plain Content Credentials, or no metadata at all.

Limits: it reads metadata, not pixels. Hidden pixel watermarks such as Google's SynthID, and visual mistakes such as extra fingers, need a trained model, so a clean result is not proof that a picture is real. Content Credentials are found but their signatures are not verified.

## Run it
```
npx @pymite6941/slopguard package.json requirements.txt
npx @pymite6941/slopguard --json package.json
```
Node 18 or newer. Zero dependencies.
Exit code 1 when any HIGH warning is found, so a CI job can fail on it.

## Develop
```
npm test        # 22 offline tests
npm run demo    # runs against examples/ (2 planted fake packages)
```
The original Python version is in `python/` for reference.

## Built for GenHacks
Track: AI, Agentic Systems, Cybersecurity, and Dev Tools.

AI tools used: Claude helped write the day 1 code (Python and the JavaScript port) and tests. Keep this list up to date; GenHacks asks you to list AI tools in the project description.
