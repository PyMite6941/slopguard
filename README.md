# SlopGuard

**SlopGuard helps cut down AI slop in programming and in image creation.** It's a small npm package that people and AI models can install, run from the command line, or call as a tool over MCP (Model Context Protocol).

It does two jobs today:
1. **Code slop:** checks package names before they're installed. AI coding assistants sometimes suggest packages that don't exist. Attackers watch for those names, publish harmful packages under them, and wait for someone to install them. This is called **slopsquatting**. SlopGuard flags names that don't exist on npm or PyPI, and packages that were published only days ago.
2. **Image slop:** reads the data hidden inside an image and says whether it looks AI-made.

It has zero dependencies. A security tool that pulls in hundreds of other packages is a risk itself, so SlopGuard uses only what Node.js ships with.

## Install
Needs Node.js 18 or newer.
```
npm install -g @pymite6941/slopguard
```
Or run it once without installing:
```
npx @pymite6941/slopguard package.json
```
> Not published to npm yet. Until it is, clone this repo and run `node bin/slopguard.js` in place of `slopguard`.

## Use it from the command line
```
slopguard package.json requirements.txt      # check every dependency in these files
slopguard --json package.json                # same, as JSON for scripts and CI
slopguard image photo.jpg art.png            # check images for signs of AI
slopguard mcp                                # run as an MCP server (see below)
```
Exit code 1 means a HIGH warning was found (or an image is likely AI-made), so a CI job can fail on it.

### Package checks
| Level | Meaning |
|---|---|
| HIGH | The package doesn't exist on npm or PyPI. It may be a name an AI made up. |
| MEDIUM | The package's first version is less than 30 days old. |
| INFO | The registry couldn't be reached, so the package wasn't checked. |

Dependencies that don't come from a registry (local folders, workspaces, git and URLs) are skipped.

### Image checks
Works on PNG, JPEG and WebP.
| Level | Sign |
|---|---|
| HIGH | An IPTC "AI-generated" label (digital source type `trainedAlgorithmicMedia`) |
| HIGH | Content Credentials (C2PA) that name an AI tool |
| HIGH | Stable Diffusion or ComfyUI settings saved in the file |
| HIGH | An AI tool name (Midjourney, DALL-E, ...) in the Software or description fields |
| LOW | A picture size AI tools often output, like 1024x1024 |
| INFO | Camera details, plain Content Credentials, or no metadata at all |

Limits: it reads metadata, not pixels. Watermarks hidden in the pixels (like Google's SynthID) and visual mistakes (like extra fingers) need a trained model, so **a clean result is not proof that an image is real**. Content Credentials are found and read, but their signatures are not verified; use [contentcredentials.org/verify](https://contentcredentials.org/verify) for that.

## Use it from an AI model (MCP)
`slopguard mcp` starts an MCP server over stdio. An AI coding agent can then call SlopGuard before it installs a package or uses an image.

Tools it offers:
| Tool | What it does |
|---|---|
| `check_packages` | Checks a list of npm or PyPI names before installing them |
| `check_dependency_file` | Checks every package in a `package.json` or `requirements.txt` |
| `check_image` | Checks an image file for signs of AI generation |

Example setup for an MCP client that reads a JSON config (Claude Desktop, Cursor and others use this shape):
```json
{
  "mcpServers": {
    "slopguard": {
      "command": "npx",
      "args": ["-y", "@pymite6941/slopguard", "mcp"]
    }
  }
}
```
To run it from a clone of this repo instead, point `command` at `node` and `args` at `["/path/to/slopguard/bin/slopguard.js", "mcp"]`.

## What's done and what's next
Done:
- Package existence and age checks for npm and PyPI
- Image metadata checks (IPTC label, Content Credentials, generator settings, tool names)
- Command line with text and JSON output
- MCP server with three tools
- 32 offline tests

Next:
- Look-alike name check (`expres` vs `express`)
- Download counts and a combined risk score
- `slopguard add <pkg>`: check a package, then install it only if it passes
- GitHub Action that comments on pull requests

## Develop
```
npm test        # 32 offline tests, no internet needed
npm run demo    # runs against examples/
```
The first version, written in Python, is in `python/` for reference.

## Built for GenHacks
SlopGuard is my entry for [GenHacks](https://genhacks-open.devpost.com/), a free online hackathon for students on Devpost.

| | |
|---|---|
| Track | AI, Agentic Systems, Cybersecurity, and Dev Tools |
| Built | Started Dec 20, 2026, after the hackathon opened on Nov 1 (the first commit in this repo shows the date) |
| Team | Solo |
| Deadline | Dec 26, 2026, 5:00 PM Eastern Time |

### Why it fits the track
- **AI:** it catches mistakes AI tools make (invented package names, unlabelled AI images), and AI agents can call it themselves over MCP.
- **Cybersecurity:** slopsquatting is a real supply-chain attack; SlopGuard stops it before `npm install` or `pip install` runs.
- **Dev tools:** a zero-dependency command line, JSON output for CI, and an MCP server for coding agents.

### How it lines up with the judging (25% each)
- **Impact:** blocks a supply-chain attack that grows as more people code with AI, and helps people tell when an image is AI-made.
- **Technical execution:** reads npm and PyPI registries, parses PNG, JPEG and WebP files byte by byte, speaks MCP over stdio, all with no dependencies; 32 offline tests.
- **Creativity:** one small tool for two kinds of AI slop, code and images, that AI agents can use on themselves.
- **Presentation:** a 3-minute demo video and this README.

### Rules checklist
- [x] New project, started after the hackathon began
- [x] AI tools listed (see "Disclosure: built with AI" below)
- [x] Code in a public GitHub repository
- [ ] Demo video, up to 3 minutes, on YouTube or Vimeo with embedding on
- [ ] Devpost project page: what it does, how it was built, tools used, track

## Disclosure: built with AI
I'm building SlopGuard with help from AI. Claude (by Anthropic) wrote much of the starter code, the JavaScript port, the image and MCP features, the tests and these docs, working from my instructions. I review the code, decide what goes in, and write parts myself.

It's fair to point out that a tool against AI slop is being built with AI. The aim isn't to avoid AI. It's to use it with care: check what it produces, and catch the mistakes it makes, like inventing package names.

GenHacks asks entrants to list the AI tools they used; this section is that list.

## Contributing
See [CONTRIBUTING.md](CONTRIBUTING.md).

## License
MIT. See [LICENSE](LICENSE).
