// Ask the package registries about a package. Uses Node's built-in fetch (Node 18+).
//   PyPI: https://pypi.org/pypi/<name>/json   -> 404 means it does not exist
//   npm:  https://registry.npmjs.org/<name>   -> 404 means it does not exist

const USER_AGENT = "slopguard/0.1 (package safety checker)";
const TIMEOUT_MS = 10_000;

/**
 * @typedef {Object} PackageInfo
 * @property {string} name
 * @property {"pypi"|"npm"} ecosystem
 * @property {boolean} exists
 * @property {Date|null} created   when the first version was published
 * @property {string|null} error   set when the registry could not be reached
 */

/** Oldest upload time across every release file of a PyPI package. */
export function pypiCreated(data) {
  const times = Object.values(data.releases ?? {})
    .flat()
    .map((file) => file.upload_time_iso_8601)
    .filter(Boolean)
    .map((text) => new Date(text));
  if (times.length === 0) return null;
  return new Date(Math.min(...times.map((t) => t.getTime())));
}

export function npmCreated(data) {
  const created = data.time?.created;
  return created ? new Date(created) : null;
}

export function registryUrl(name, ecosystem) {
  if (ecosystem === "pypi") return `https://pypi.org/pypi/${encodeURIComponent(name)}/json`;
  // Scoped names like @types/node keep the @ but encode the slash.
  if (ecosystem === "npm") return `https://registry.npmjs.org/${encodeURIComponent(name).replace(/^%40/, "@")}`;
  throw new Error(`Unknown ecosystem: ${ecosystem}`);
}

/**
 * @param {string} name
 * @param {"pypi"|"npm"} ecosystem
 * @param {typeof fetch} fetchImpl  swap in a fake for tests
 * @returns {Promise<PackageInfo>}
 */
export async function lookup(name, ecosystem, fetchImpl = fetch) {
  const base = { name, ecosystem, exists: false, created: null, error: null };
  let response;
  try {
    response = await fetchImpl(registryUrl(name, ecosystem), {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    return { ...base, error: err.message ?? String(err) };
  }
  if (response.status === 404) return base;
  if (!response.ok) return { ...base, error: `HTTP ${response.status}` };
  let data;
  try {
    data = await response.json(); // can still fail: a timeout or a cut-off reply
  } catch (err) {
    return { ...base, error: err.message ?? String(err) };
  }
  const created = ecosystem === "pypi" ? pypiCreated(data) : npmCreated(data);
  return { ...base, exists: true, created };
}
