// Fails the release in under two minutes when NPM_TOKEN cannot publish @awmate packages,
// instead of surfacing a 404 only after the 40-minute builds. The registry answers 404 —
// not 403 — on PUT for scoped packages the caller may not publish, and it used to be the
// only symptom of an expired token or a lost org membership.
//
// Rights are read from /-/org/<scope>/package, which lists per-package write permissions.
// The /-/org/<scope>/members endpoint is NOT usable for this: the registry 404s it even for
// accounts that hold write access.
//
// Env: NPM_TOKEN or NODE_AUTH_TOKEN. Exits 0 only when the token authenticates and holds
// write permission on at least one @<scope> package.

const token = process.env.NPM_TOKEN ?? process.env.NODE_AUTH_TOKEN
const scope = (process.env.NPM_PREFLIGHT_SCOPE ?? "awmate").replace(/^@/, "")

function fail(message) {
  console.error(`npm preflight failed: ${message}`)
  process.exit(1)
}

if (!token) fail("NPM_TOKEN is not set. Add it under Settings → Secrets and variables → Actions → NPM_TOKEN.")

const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" }

const who = await fetch("https://registry.npmjs.org/-/whoami", { headers })
if (!who.ok) {
  fail(
    `NPM_TOKEN is not accepted by the registry (whoami returned ${who.status}). The token expired or was revoked.\n` +
      `Fix: sign in at https://www.npmjs.com, generate a new token (classic, type Automation, or granular with read-write on @${scope} packages),\n` +
      `and update the NPM_TOKEN secret under Settings → Secrets and variables → Actions.`,
  )
}
const identity = await who.json().catch(() => ({}))
const username = identity.username ?? "unknown"

const packages = await fetch(`https://registry.npmjs.org/-/org/${scope}/package`, { headers })
if (!packages.ok) {
  fail(
    `The npm account "${username}" has no package access to the @${scope} scope (package list returned ${packages.status}).\n` +
      `The registry reports missing publish rights as a 404 on publish, not a 403. Fix one of:\n` +
      `  1. From the ${scope} org owner account, open https://www.npmjs.com/org/${scope} → Packages and grant "${username}" write on the org's packages.\n` +
      `  2. NPM_TOKEN is a granular token without package access: generate one at https://www.npmjs.com/settings/~/tokens with "Read and write" permission on the @${scope} org's packages.\n` +
      `Then update the NPM_TOKEN secret and re-run the failed publish jobs.`,
  )
}
const grants = await packages.json().catch(() => null)
const writable = Object.entries(grants ?? {}).filter(([, access]) => access === "write").map(([name]) => name)
if (!writable.length) {
  fail(
    `The npm account "${username}" holds no write permission on any @${scope} package (grants: ${JSON.stringify(grants)}).\n` +
      `Fix: from the ${scope} org owner account, grant "${username}" write on the org's packages (https://www.npmjs.com/org/${scope}),\n` +
      `then update the NPM_TOKEN secret and re-run the failed publish jobs.`,
  )
}

console.log(`npm preflight ok: "${username}" can publish ${writable.length} @${scope} package${writable.length === 1 ? "" : "s"}`)
