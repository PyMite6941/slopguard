# SlopGuard day 1 guide

Today's goal: given a dependency file, say which packages don't exist or are brand new. That works now. This guide walks through how, then gives you day 2 to build yourself.

## How the pieces fit
```
requirements.txt / package.json
        |
   parsers.py   -> list of Dependency(name, ecosystem, file, line)
        |
   registry.py  -> PackageInfo(exists?, created when?)   [asks PyPI / npm over HTTPS]
        |
   checks.py    -> list of Finding(level, message)        [one function per rule]
        |
   cli.py       -> prints the report, exit code 1 if anything is HIGH
```
Each file does one job. That makes each part easy to test on its own.

## 1. parsers.py: reading the files
- `requirements.txt` lines look like `flask[async]==3.0.0 ; python_version >= "3.9"`. We only want `flask`. The regex `^\s*([A-Za-z0-9][A-Za-z0-9._-]*)` grabs the name at the start and ignores the rest.
- Lines starting with `-` (like `-r other.txt`), URLs and local paths are skipped, because they aren't package names on PyPI.
- `package.json` is JSON, so `json.loads` does the work. We read four sections: dependencies, devDependencies, optionalDependencies, peerDependencies.

## 2. registry.py: asking PyPI and npm
- PyPI has a free JSON page for every package: `https://pypi.org/pypi/<name>/json`. npm has `https://registry.npmjs.org/<name>`.
- The key idea: **a 404 (not found) means the package doesn't exist.** That one fact is the main slopsquatting check.
- To find a package's age: on PyPI we take the oldest upload time across all releases; on npm we read `time.created`.
- `urllib` is Python's built-in way to make web requests, so there's nothing to `pip install`. We set a `User-Agent` and a 10-second timeout so one slow request can't freeze the tool.
- If the network fails, we return `error=...` instead of crashing. The report then shows an INFO line, not a false "missing".

## 3. checks.py: rules
- Each rule is a small function: it gets one `PackageInfo` and returns a `Finding` or `None`.
- `RULES = [rule_missing, rule_too_new]` is the list that runs. **To add a check, write a function and add it to this list.** Nothing else changes.
- `now` is passed in instead of read inside the rule. That's what lets the tests use a fixed date (Dec 20, 2026) and always give the same result.

## 4. cli.py: the command
- `argparse` turns `python -m slopguard a.txt b.json` into a list of files.
- `__main__.py` is what makes `python -m slopguard` work.
- It returns exit code 1 when anything is HIGH. A GitHub Action (day 4) uses that to mark the check as failed.

## 5. tests/
- The tests don't touch the internet: they feed in fake registry data. That's why they run in milliseconds and never break because PyPI is slow.
- Run: `python -m unittest discover tests`. 8 tests pass today.

## Try it
```
python -m slopguard examples/requirements.txt examples/package.json
```
Expected: two HIGH warnings, for the two made-up packages planted in `examples/`.

## Day 2: your turn (look-alike names)
Goal: warn when a package name is one or two letters away from a popular one, like `reqeusts` vs `requests`.

1. Make `slopguard/popular.py` with a list of about 100 popular PyPI names and 100 npm names (start by typing the ones you know; later you can load a bigger list).
2. Write `edit_distance(a, b)`: the fewest single-letter inserts, deletes or swaps to turn `a` into `b`. This is the classic Levenshtein algorithm: a table where cell `[i][j]` = distance between the first `i` letters of `a` and the first `j` of `b`.
3. Write `rule_lookalike(info, now)`: if the name isn't itself popular but is within distance 1 or 2 of a popular name, return a MEDIUM finding that names the popular package.
4. Add it to `RULES` and write tests: `reqeusts` should warn, `requests` should not, `numpy` should not.

Hint for step 2: start with `prev = list(range(len(b) + 1))`, then for each letter of `a` build the next row from the one before.

If you get stuck, ask me and I'll check your code rather than write it.
