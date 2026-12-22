# Contributing to SlopGuard

Thanks for helping. SlopGuard is small on purpose, so a few rules keep it that way.

## Ground rules
- **No dependencies.** Use only what Node.js 18+ ships with (`fetch`, `node:fs`, `node:zlib`, `node:test`, ...). A security tool shouldn't pull in other people's code.
- **No false alarms over missed hints.** If a check could flag ordinary files, make it weaker (LOW or INFO) or leave it out.
- **Say what it can't do.** If a check has limits, put them in the message and the README.
- **Tests stay offline.** Pass a fake `fetch` or build test files byte by byte, like the existing tests do.

## Getting started
```
git clone https://github.com/PyMite6941/slopguard
cd slopguard
npm test
npm run demo
```

## How the code is laid out
| File | Job |
|---|---|
| `src/parsers.js` | Reads `package.json` and `requirements.txt` |
| `src/registry.js` | Asks npm and PyPI about a package |
| `src/checks.js` | Package rules (add new ones to `RULES`) |
| `src/image.js` | Reads image metadata and runs image rules (`IMAGE_RULES`) |
| `src/mcp.js` | The MCP server |
| `src/cli.js` | The command line |
| `bin/slopguard.js` | The command npm installs |

To add a check, write one function that takes the facts and returns a finding (or `null`), add it to the rules list, and add a test.

## Making a change
1. Fork the repo and make a branch.
2. Make your change and add or update tests.
3. Run `npm test`; everything must pass.
4. Open a pull request that says what changed and why.

## Using AI to help
That's fine. Say so in your pull request, and make sure you understand and have tested every line you send.

## Reporting a problem
Open an issue with what you ran, what you expected and what happened. For a security problem, please don't post details publicly; open an issue asking for a private contact first.
