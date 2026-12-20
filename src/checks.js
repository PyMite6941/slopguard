// Rules that turn registry facts into warnings.
// Each rule gets one PackageInfo and returns a Finding or null.
// To add a check (day 2: look-alike names), write a function and add it to RULES.

export const NEW_PACKAGE_DAYS = 30; // younger than this = suspicious
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @typedef {Object} Finding
 * @property {string} package
 * @property {"HIGH"|"MEDIUM"|"INFO"} level
 * @property {string} rule
 * @property {string} message
 */

export function ruleMissing(info, now) {
  if (info.error) {
    return { package: info.name, level: "INFO", rule: "unreachable", message: `Could not check the registry for '${info.name}': ${info.error}` };
  }
  if (!info.exists) {
    return {
      package: info.name, level: "HIGH", rule: "missing",
      message: `'${info.name}' does not exist on ${info.ecosystem}. It may be a name an AI made up. Anyone could register it later with harmful code.`,
    };
  }
  return null;
}

export function ruleTooNew(info, now) {
  if (!info.exists || !info.created) return null;
  const ageDays = Math.floor((now - info.created) / DAY_MS);
  if (ageDays < NEW_PACKAGE_DAYS) {
    return {
      package: info.name, level: "MEDIUM", rule: "too_new",
      message: `'${info.name}' was first published ${ageDays} day(s) ago. Brand-new packages are a common trick; check who made it.`,
    };
  }
  return null;
}

export const RULES = [ruleMissing, ruleTooNew];

/** @returns {Finding[]} */
export function runChecks(infos, now = new Date()) {
  const findings = [];
  for (const info of infos) {
    for (const rule of RULES) {
      const finding = rule(info, now);
      if (finding) findings.push(finding);
    }
  }
  return findings;
}
