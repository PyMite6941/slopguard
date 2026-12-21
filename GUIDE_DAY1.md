# SlopGuard day 1 guide (JavaScript)

Today's goal works now: given a dependency file, say which packages don't exist or are brand new. This guide walks through how, then gives you day 2 to build yourself.

## How the pieces fit
```
requirements.txt / package.json
        |
   src/parsers.js   -> list of { name, ecosystem, source, line }
        |
   src/registry.js  -> { exists, created }      asks npm / PyPI with fetch
        |
   src/checks.js    -> list of findings          one function per rule
        |
   src/cli.js       -> prints the report, exit code 1 if anything is HIGH
        |
   bin/slopguard.js -> the command npm installs
```
Each file does one job, so each part is easy to test on its own. The Python version in `python/` has the same shape, so you can read the two side by side.

## 1. package.json: what makes it an npm package
- `"type": "module"` lets every file use `import` / `export`.
- `"bin": { "slopguard": "bin/slopguard.js" }` tells npm to create a `slopguard` command when someone installs it.
- `"files": ["bin", "src"]` means only those folders get published. Tests and examples stay out.
- `bin/slopguard.js` starts with `#!/usr/bin/env node`. That first line tells the computer to run the file with Node.

## 2. src/parsers.js: reading the files
- `requirements.txt` lines look like `flask[async]==3.0.0 ; python_version >= "3.9"`. The regex `^\s*([A-Za-z0-9][A-Za-z0-9._-]*)` grabs `flask` at the start and ignores the rest.
- Lines starting with `-` (like `-r other.txt`), URLs and local paths are skipped.
- `package.json` is JSON, so `JSON.parse` does the work. Four sections are read.
- `data[section] ?? {}` means "use an empty object if that section is missing", so a file with no devDependencies doesn't crash.

## 3. src/registry.js: asking npm and PyPI
- **A 404 (not found) means the package doesn't exist.** That one fact is the main slopsquatting check.
- `fetch` is built into Node 18+, so nothing to install. `AbortSignal.timeout(10_000)` stops waiting after 10 seconds.
- Age: on PyPI, the oldest upload across all releases; on npm, `time.created`.
- `lookup` takes a `fetchImpl` argument. Normally it's the real `fetch`. Tests pass a fake one that returns a 404 or a 200 instantly, so tests never need the internet.
- `async` / `await`: asking a registry takes time, so the function returns a Promise. `await` waits for it without freezing the program.

## 4. src/checks.js: rules
- Each rule is a small function: it gets one package's info and returns a finding or `null`.
- `RULES = [ruleMissing, ruleTooNew]` is the list that runs. **To add a check, write a function and add it to this list.**
- `now` is passed in, so tests can use a fixed date (Dec 20, 2026) and always get the same result.

## 5. src/cli.js: the command
- `parseArgs` (built into Node) reads `--json`, `--help`, `--version` and the file names.
- `Promise.all(deps.map(...))` asks about every package at the same time. Twenty packages take about as long as one.
- `--json` prints machine-readable output; the GitHub Action (day 4) will use it.

## 6. Tests
- `npm test` runs `node --test`, which finds files ending in `.test.js`. 11 tests pass, offline.

## Try it
```
npm run demo
```
Expected: two HIGH warnings, for the two made-up packages in `examples/`.

To see exactly what npm would publish: `npm pack --dry-run`.

## Day 2: your turn (look-alike names)
Goal: warn when a name is one or two letters away from a popular one, like `expres` vs `express` or `reqeusts` vs `requests`.

1. Make `src/lookalike.js` that exports two lists: about 100 popular npm names and 100 popular PyPI names. Start with the ones you know.
2. Write `export function editDistance(a, b)`: the fewest single-letter inserts, deletes or swaps to turn `a` into `b` (the Levenshtein distance).
3. Write `export function ruleLookalike(info, now)`: if the name isn't itself popular but is within distance 1 or 2 of a popular name in the same ecosystem, return a MEDIUM finding that names the popular package.
4. Import it in `src/checks.js` and add it to `RULES`.
5. Add tests in `test/lookalike.test.js`: `expres` should warn, `express` should not, `react` should not.

Hint for step 2: keep one row of numbers. Start with `let prev = Array.from({ length: b.length + 1 }, (_, j) => j)`, then for each letter of `a` build the next row from `prev`. Each cell is the smallest of: the cell above + 1, the cell to the left + 1, or the diagonal cell + (0 if the letters match, else 1).

Send me your code when you're done and I'll review it without rewriting it.

## Bonus: the AI image check (src/image.js)
`slopguard image picture.png` reads the bytes of an image file to find signs it was AI-made.

How image files store hidden data:
- **PNG** is a list of "chunks": 4 bytes of length, 4 letters of type, the data, then a checksum. `IHDR` holds the size, `tEXt` / `iTXt` hold text (Stable Diffusion saves its settings in a `tEXt` chunk called `parameters`), and `caBX` holds Content Credentials.
- **JPEG** is a list of "segments" that start with the byte `0xFF` and a marker. `APP1` holds EXIF (camera and Software fields) or XMP (an XML block), `APP11` holds Content Credentials.
- **EXIF** is a tiny TIFF file: a header that says which byte order it uses (`II` = little-endian, `MM` = big-endian), then a table of tagged values. Tag `0x0131` is Software.
- **Content Credentials (C2PA)** are a signed record of how a picture was made. OpenAI, Adobe, Google and others add them to AI images. We find the record and read its text; we don't check the signature.

Fun fact you'll see in the demo: the example image got real Content Credentials from the tool that saved it, and SlopGuard spots them.

What it can't do yet: read watermarks hidden in the pixels (SynthID), or judge how the picture looks. Those would need image decoding plus a trained model. That could be an optional plugin later, so the main tool stays small and free of dependencies.
