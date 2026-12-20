// The command: slopguard [--json] <files...>
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { parseFile } from "./parsers.js";
import { lookup } from "./registry.js";
import { runChecks } from "./checks.js";

const LABELS = { HIGH: "[HIGH]  ", MEDIUM: "[MEDIUM]", INFO: "[INFO]  " };
const HELP = `Usage: slopguard [--json] <requirements.txt | package.json> ...

Flags packages that don't exist (HIGH) or were first published under 30 days ago (MEDIUM).
Exit codes: 0 = fine, 1 = a HIGH warning was found.`;

export async function main(argv = process.argv.slice(2), out = console) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });

  if (values.version) {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    out.log(pkg.version);
    return 0;
  }
  if (values.help || positionals.length === 0) {
    out.log(HELP);
    return values.help ? 0 : 2;
  }

  const deps = positionals.flatMap(parseFile);
  // Look up every package at the same time instead of one after another.
  const infos = await Promise.all(deps.map((d) => lookup(d.name, d.ecosystem)));
  const findings = runChecks(infos);
  const high = findings.filter((f) => f.level === "HIGH").length;

  if (values.json) {
    out.log(JSON.stringify({ checked: deps.length, findings }, null, 2));
  } else {
    out.log(`Checking ${deps.length} package(s)...`);
    if (findings.length === 0) out.log("All packages look fine.");
    for (const f of findings) out.log(`${LABELS[f.level]} ${f.message}`);
    if (findings.length) out.log(`\n${findings.length} warning(s), ${high} high.`);
  }
  return high > 0 ? 1 : 0;
}
