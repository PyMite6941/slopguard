// Offline tests: no internet needed. Run with  npm test  (or  node --test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { parseRequirements, parsePackageJson } from "../src/parsers.js";
import { pypiCreated, npmCreated, registryUrl, lookup } from "../src/registry.js";
import { runChecks } from "../src/checks.js";

const example = (file) => fileURLToPath(new URL(`../examples/${file}`, import.meta.url));
const NOW = new Date("2026-12-20T00:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

test("requirements.txt gives names only", () => {
  assert.deepEqual(parseRequirements(example("requirements.txt")).map((d) => d.name),
    ["requests", "flask", "fastjson-secure-utils"]);
});

test("package.json reads every dependency section", () => {
  assert.deepEqual(parsePackageJson(example("package.json")).map((d) => d.name),
    ["express", "@types/node", "react-hooks-super-helper-ai"]);
});

test("PyPI age = oldest upload", () => {
  const data = { releases: {
    "2.0": [{ upload_time_iso_8601: "2021-01-01T00:00:00.000Z" }],
    "1.0": [{ upload_time_iso_8601: "2015-06-01T00:00:00.000Z" }],
    "0.0": [],
  } };
  assert.equal(pypiCreated(data).getUTCFullYear(), 2015);
});

test("npm age = time.created", () => {
  assert.equal(npmCreated({ time: { created: "2010-11-02T10:00:00.000Z" } }).getUTCFullYear(), 2010);
});

test("scoped npm names keep the @", () => {
  assert.equal(registryUrl("@types/node", "npm"), "https://registry.npmjs.org/@types%2Fnode");
});

test("missing package is HIGH", () => {
  const findings = runChecks([{ name: "fake-pkg", ecosystem: "pypi", exists: false, created: null, error: null }], NOW);
  assert.deepEqual(findings.map((f) => [f.rule, f.level]), [["missing", "HIGH"]]);
});

test("brand-new package is MEDIUM", () => {
  const info = { name: "brand-new", ecosystem: "npm", exists: true, created: new Date(NOW - 3 * DAY), error: null };
  assert.deepEqual(runChecks([info], NOW).map((f) => f.rule), ["too_new"]);
});

test("old package is fine", () => {
  const info = { name: "requests", ecosystem: "pypi", exists: true, created: new Date(NOW - 4000 * DAY), error: null };
  assert.deepEqual(runChecks([info], NOW), []);
});

test("network failure is INFO, not a false 'missing'", () => {
  const info = { name: "x", ecosystem: "pypi", exists: false, created: null, error: "timed out" };
  assert.deepEqual(runChecks([info], NOW).map((f) => f.level), ["INFO"]);
});

test("lookup turns a 404 into exists=false", async () => {
  const fake404 = async () => new Response("", { status: 404 });
  const info = await lookup("nope", "npm", fake404);
  assert.equal(info.exists, false);
  assert.equal(info.error, null);
});

test("lookup reads the created date from a 200", async () => {
  const fake200 = async () => Response.json({ time: { created: "2012-01-01T00:00:00Z" } });
  const info = await lookup("express", "npm", fake200);
  assert.equal(info.exists, true);
  assert.equal(info.created.getUTCFullYear(), 2012);
});
