# Plan: SlopGuard as an npm package

Goal: anyone can run `npx <name> package.json requirements.txt` with nothing else installed, and add it to GitHub as an Action. Target: published before the GenHacks deadline (Dec 27, 5 AM Bangkok).

## 1. The name (decide first)
Checked on the npm registry on Dec 20, 2026:

| Name | Status |
|---|---|
| `slopguard` | **Taken** (a different tool that detects AI-written code patterns) |
| `slop-guard` | Free, but npm usually blocks names that only differ by punctuation from an existing one, so it will likely be refused |
| `@<your-npm-username>/slopguard` | Free. A "scoped" name under your own npm account. Nobody else can take it. **Recommended** |
| `slopsentry`, `realpkg`, `phantom-dep-check`, `pkg-reality-check` | Free (unscoped options if you want a short name) |

Scoped install looks like `npx @pymite6941/slopguard package.json` (only if your npm username is pymite6941).

## 2. Other tools already doing this (know your competition)
| Package | What it does | Version |
|---|---|---|
| `slopcheck` | Scans markdown and config files for made-up npm names | 0.2.0 (Mar 2026) |
| `slopsquat-guard` | Checks npm names that AI agents commonly invent | 0.1.0 (Aug 2026) |

How SlopGuard stands out, which is what the judges' creativity score looks at:
- **Two ecosystems in one tool:** npm **and** PyPI. The others only do npm.
- **A risk score from several signals:** missing, brand-new, low downloads, look-alike name. Not just "exists or not".
- **Check before install:** `npx slopguard add <pkg>` checks a package first and only then runs `npm install <pkg>`. This stops the attack at the moment it happens.
- **Zero dependencies:** a security tool that pulls in 200 other packages is a risk itself. SlopGuard pulls in none.

## 3. Language: rewrite the core in JavaScript
npm packages run on Node.js, so the Python code gets ported. The ideas and file layout stay the same; only the syntax changes.
- **Plain JavaScript (ES modules) with JSDoc type comments**, not TypeScript. No build step, so what you write is exactly what runs. You still get type hints in VS Code.
- **Node 18 or newer.** It has `fetch` built in (no `axios` needed) and a built-in test runner (`node --test`, no `jest` needed).
- The Python version stays in a `python/` folder as a reference, or can be dropped.

## 4. Package layout
```
slopguard/
  package.json          name, version, "bin", "type": "module", "engines": {"node": ">=18"}
  bin/slopguard.js      #!/usr/bin/env node  -> the command people run
  src/parsers.js        read package.json, requirements.txt (same logic as parsers.py)
  src/registry.js       ask npm / PyPI with fetch (same logic as registry.py)
  src/checks.js         the RULES list (same logic as checks.py)
  src/lookalike.js      day 2: edit distance + popular names
  src/report.js         text output, JSON output (--json), exit codes
  test/*.test.js        node --test, offline, fake registry data
  action.yml            the GitHub Action (runs: npx ...)
  README.md  LICENSE
```
Key `package.json` fields:
- `"bin": { "slopguard": "bin/slopguard.js" }` makes the command exist after install.
- `"files": ["bin", "src"]` keeps tests and examples out of the published package.
- `"type": "module"` lets you use `import` instead of `require`.
- `"license": "MIT"` (or your choice).

## 5. Commands
- `slopguard <files...>`: check dependency files (what the Python version does now).
- `slopguard add <pkg>`: check one package, then run `npm install <pkg>` only if it passes (asks first on a MEDIUM warning).
- `--json`: machine-readable output for the GitHub Action and other tools.
- Exit codes: 0 = fine, 1 = HIGH found, 2 = could not check (network).

## 6. Build order (fits the 7-day GenHacks plan)
1. **Dec 20:** port day 1 to JavaScript (parsers, registry, checks, CLI, tests). Run it with `node bin/slopguard.js examples/package.json`.
2. **Dec 21:** your day 2 exercise, now in JavaScript: `src/lookalike.js`.
3. **Dec 22:** download counts (npm: `api.npmjs.org/downloads/point/last-week/<pkg>`, PyPI: pypistats) and the risk score; `--json`.
4. **Dec 23:** `slopguard add <pkg>` and `action.yml`.
5. **Dec 24:** test with `npm pack` (builds the exact file npm would publish) and `npm install -g ./slopguard-0.1.0.tgz` on your laptop.
6. **Dec 25:** README with a GIF, `npm publish --access public` (scoped packages need `--access public` to be free and public).
7. **Dec 26:** demo video showing `npx` running on a fresh folder; submit to GenHacks.

## 7. Publishing: what's yours to do
- Make an npm account at npmjs.com and turn on two-factor sign-in. Your username becomes the scope (`@username/...`).
- `npm login`, then `npm publish --access public` from the project folder. Publishing is public and a version number can't be reused, so check `npm pack` output first.
- Bump the version for each release: `npm version patch` (0.1.0 -> 0.1.1).

## 8. Open choices for you
- Name: scoped `@username/slopguard`, or a short unscoped name?
- Keep the Python version alongside, or JavaScript only?
