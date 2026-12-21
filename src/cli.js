// The command: slopguard [--json] <files...>
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { parseFile } from "./parsers.js";
import { lookup } from "./registry.js";
import { runChecks } from "./checks.js";
import { checkImageFile } from "./image.js";
import { serve } from "./mcp.js";

const LABELS = { HIGH: "[HIGH]  ", MEDIUM: "[MEDIUM]", LOW: "[LOW]   ", INFO: "[INFO]  " };
const HELP = `Usage:
  slopguard [--json] <requirements.txt | package.json> ...
      Flags packages that don't exist (HIGH) or were first published under 30 days ago (MEDIUM).
  slopguard image [--json] <picture.png | .jpg | .webp> ...
      Reads an image's hidden data and says whether it looks AI-made.
  slopguard mcp
      Runs as an MCP server on stdio, so AI coding agents can call SlopGuard as a tool.

Exit codes: 0 = fine, 1 = a HIGH warning was found (or an image is likely AI-made), 2 = usage error.`;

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

  if (positionals[0] === "mcp") {
    serve();
    return new Promise(() => {}); // keep running until the agent closes the connection
  }
  if (positionals[0] === "image") return imageMode(positionals.slice(1), values.json, out);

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

function imageMode(files, json, out) {
  if (files.length === 0) {
    out.log(HELP);
    return 2;
  }
  const results = files.map((file) => {
    const { meta, findings, verdict } = checkImageFile(file);
    return { file, type: meta.type, width: meta.width, height: meta.height, verdict, findings };
  });
  if (json) {
    out.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) {
      const size = r.width ? ` ${r.width}x${r.height}` : "";
      out.log(`\n${r.file} (${r.type}${size}): ${r.verdict}`);
      for (const f of r.findings) out.log(`  ${(LABELS[f.level] ?? `[${f.level}]`).padEnd(8)} ${f.message}`);
    }
    out.log("\nNote: hidden pixel watermarks (like Google's SynthID) can't be read from metadata, so a clean result is not proof.");
  }
  return results.some((r) => r.verdict === "Likely AI-made") ? 1 : 0;
}
