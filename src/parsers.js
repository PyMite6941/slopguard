// Read dependency files and pull out package names.
// Same logic as python/slopguard/parsers.py, written for Node.js.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

/**
 * @typedef {Object} Dependency
 * @property {string} name       the package name as written
 * @property {"pypi"|"npm"} ecosystem
 * @property {string} source     which file it came from
 * @property {number} line       line number (0 for JSON, which has no useful lines)
 */

// A requirement line starts with the package name. Versions (==1.2), extras ([security])
// and markers (; python_version ...) after the name are ignored.
const REQ_NAME = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)/;

/** @returns {Dependency[]} */
export function parseRequirements(path) {
  const deps = [];
  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  lines.forEach((raw, index) => {
    const line = raw.split("#")[0].trim();                    // drop comments
    if (!line || line.startsWith("-")) return;                // blanks and options like -r, -e
    if (line.includes("://") || line.startsWith(".") || line.startsWith("/")) return; // URLs, local paths
    const match = REQ_NAME.exec(line);
    if (match) deps.push({ name: match[1], ecosystem: "pypi", source: path, line: index + 1 });
  });
  return deps;
}

const NPM_SECTIONS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

// Versions that don't come from the npm registry: local folders, workspaces, git and URLs.
// Looking these names up on npm would give a false "does not exist" warning.
const NOT_FROM_NPM = /^(file|link|portal|workspace|git[a-z+]*|https?|ssh|bitbucket|gist):|^git@|^[\w.~-]*\//i;
// "npm:real-name@^1.0.0" installs real-name under another name, so real-name is what to check.
const NPM_ALIAS = /^npm:(@?[^@]+)/;

/** @returns {Dependency[]} */
export function parsePackageJson(path) {
  const data = JSON.parse(readFileSync(path, "utf8"));
  const deps = [];
  for (const section of NPM_SECTIONS) {
    for (const [key, version] of Object.entries(data[section] ?? {})) {
      const spec = String(version).trim();
      if (NOT_FROM_NPM.test(spec)) continue;
      const name = NPM_ALIAS.exec(spec)?.[1] ?? key;
      deps.push({ name, ecosystem: "npm", source: path, line: 0 });
    }
  }
  return deps;
}

/** Pick the right parser from the file name. */
export function parseFile(path) {
  const name = basename(path).toLowerCase();
  if (name === "package.json") return parsePackageJson(path);
  if (name.endsWith(".txt")) return parseRequirements(path);
  throw new Error(`Don't know how to read ${path} (expected requirements*.txt or package.json)`);
}
