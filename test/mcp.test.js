// Offline tests for the MCP server: we send it JSON-RPC messages directly.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleMessage } from "../src/mcp.js";

const fakeLookup = async (name, ecosystem) =>
  name === "real-pkg"
    ? { name, ecosystem, exists: true, created: new Date("2015-01-01"), error: null }
    : { name, ecosystem, exists: false, created: null, error: null };

test("initialize names the server and offers tools", async () => {
  const r = await handleMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(r.result.serverInfo.name, "slopguard");
  assert.ok(r.result.capabilities.tools);
});

test("notifications get no reply", async () => {
  assert.equal(await handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
});

test("tools/list has the three tools", async () => {
  const r = await handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(r.result.tools.map((t) => t.name), ["check_packages", "check_dependency_file", "check_image"]);
});

test("check_packages flags a made-up name", async () => {
  const r = await handleMessage(
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "check_packages", arguments: { packages: ["real-pkg", "ai-made-up-pkg"], ecosystem: "npm" } } },
    fakeLookup,
  );
  assert.equal(r.result.isError, false);
  assert.match(r.result.content[0].text, /1 HIGH risk/);
  assert.equal(r.result.structuredContent.findings[0].package, "ai-made-up-pkg");
});

test("check_image reports a Stable Diffusion file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sg-"));
  const file = join(dir, "x.png");
  const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); return Buffer.concat([l, Buffer.from(type), data, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(640, 0); ihdr.writeUInt32BE(480, 4);
  writeFileSync(file, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", ihdr),
    chunk("tEXt", Buffer.from("parameters\0cat\nSteps: 20, Sampler: Euler, Seed: 1")), chunk("IEND", Buffer.alloc(0))]));
  const r = await handleMessage({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "check_image", arguments: { path: file } } });
  assert.match(r.result.content[0].text, /Likely AI-made/);
});

test("bad arguments come back as a tool error, not a crash", async () => {
  const r = await handleMessage({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "check_packages", arguments: {} } });
  assert.equal(r.result.isError, true);
});

test("unknown method is a JSON-RPC error", async () => {
  const r = await handleMessage({ jsonrpc: "2.0", id: 6, method: "resources/list" });
  assert.equal(r.error.code, -32601);
});
