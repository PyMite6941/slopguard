// A small MCP server so AI coding agents can ask SlopGuard before they install a package
// or use an image. MCP (Model Context Protocol) over stdio is JSON-RPC 2.0: one JSON message
// per line on stdin, one reply per line on stdout. No libraries needed.
import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { lookup } from "./registry.js";
import { runChecks } from "./checks.js";
import { parseFile } from "./parsers.js";
import { checkImageFile } from "./image.js";

const PROTOCOL_VERSION = "2025-06-18";
const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

export const TOOLS = [
  {
    name: "check_packages",
    description:
      "Check npm or PyPI package names BEFORE installing them. Flags names that don't exist (often invented by AI) " +
      "and packages first published under 30 days ago. Call this before suggesting or running npm install / pip install.",
    inputSchema: {
      type: "object",
      properties: {
        packages: { type: "array", items: { type: "string" }, description: "Package names, e.g. [\"express\", \"left-pad\"]" },
        ecosystem: { type: "string", enum: ["npm", "pypi"], description: "npm for JavaScript, pypi for Python" },
      },
      required: ["packages", "ecosystem"],
    },
  },
  {
    name: "check_dependency_file",
    description: "Check every package in a package.json or requirements.txt file for fake or brand-new packages.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string", description: "Path to package.json or a requirements*.txt file" } },
      required: ["path"],
    },
  },
  {
    name: "check_image",
    description:
      "Look for signs that a PNG, JPEG or WebP image was AI-generated, from its metadata and Content Credentials. " +
      "Can't see hidden pixel watermarks, so a clean result is not proof the image is real.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string", description: "Path to the image file" } },
      required: ["path"],
    },
  },
];

function summarizePackages(infos) {
  const findings = runChecks(infos);
  const high = findings.filter((f) => f.level === "HIGH").length;
  const lines = [`Checked ${infos.length} package(s): ${high ? `${high} HIGH risk` : "no HIGH risk found"}.`];
  for (const f of findings) lines.push(`[${f.level}] ${f.message}`);
  return { text: lines.join("\n"), data: { checked: infos.length, findings }, isError: false };
}

/** Run one tool. lookupImpl can be swapped for tests. */
export async function callTool(name, args = {}, lookupImpl = lookup) {
  if (name === "check_packages") {
    const names = Array.isArray(args.packages) ? args.packages : [];
    if (!names.length || !["npm", "pypi"].includes(args.ecosystem)) {
      return { text: "Give `packages` (a list of names) and `ecosystem` (npm or pypi).", isError: true };
    }
    return summarizePackages(await Promise.all(names.map((n) => lookupImpl(String(n), args.ecosystem))));
  }
  if (name === "check_dependency_file") {
    const deps = parseFile(args.path);
    return summarizePackages(await Promise.all(deps.map((d) => lookupImpl(d.name, d.ecosystem))));
  }
  if (name === "check_image") {
    const { meta, findings, verdict } = checkImageFile(args.path);
    const lines = [`${args.path} (${meta.type}${meta.width ? ` ${meta.width}x${meta.height}` : ""}): ${verdict}`];
    for (const f of findings) lines.push(`[${f.level}] ${f.message}`);
    lines.push("Hidden pixel watermarks (like SynthID) are not checked.");
    return { text: lines.join("\n"), data: { verdict, findings }, isError: false };
  }
  return { text: `Unknown tool: ${name}`, isError: true };
}

/** Answer one JSON-RPC message. Returns the reply object, or null for notifications. */
export async function handleMessage(msg, lookupImpl = lookup) {
  const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });

  if (msg.id === undefined) return null; // notifications (like notifications/initialized) get no reply
  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: msg.params?.protocolVersion ?? PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "slopguard", version: VERSION },
        instructions: "Use check_packages before installing any package you are not sure exists. Use check_image on images you are unsure about.",
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call": {
      try {
        const out = await callTool(msg.params?.name, msg.params?.arguments, lookupImpl);
        return reply({
          content: [{ type: "text", text: out.text }],
          ...(out.data ? { structuredContent: out.data } : {}),
          isError: out.isError,
        });
      } catch (err) {
        return reply({ content: [{ type: "text", text: `slopguard error: ${err.message}` }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

/** Start the server on stdin/stdout. Logs go to stderr so they never mix with protocol messages. */
export function serve(input = process.stdin, output = process.stdout) {
  const rl = createInterface({ input });
  rl.on("line", async (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      output.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n");
      return;
    }
    const answer = await handleMessage(msg);
    if (answer) output.write(JSON.stringify(answer) + "\n");
  });
  console.error("slopguard MCP server running on stdio");
}
