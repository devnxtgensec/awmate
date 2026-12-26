// Fails the release in under two minutes when NPM_TOKEN cannot publish @awmate packages,
// instead of surfacing a 404 only after the 40-minute builds. The registry answers 404 —
// not 403 — on PUT for scoped packages the caller may not publish, and it used to be the
// only symptom of an expired token or a lost org membership.
//
// Env: NPM_TOKEN or NODE_AUTH_TOKEN. Exits 0 only when the token authenticates and its
// account is a member of the @awmate org (the only accounts the registry lets publish there).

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

const members = await fetch(`https://registry.npmjs.org/-/org/${scope}/members`, { headers })
if (!members.ok) {
  fail(
    `The npm account "${username}" cannot publish to the @${scope} scope (membership check returned ${members.status}).\n` +
      `The registry reports this as a 404 on publish, not a 403. Fix one of:\n` +
      `  1. The account is not in the "${scope}" npm org: from the org owner account, open https://www.npmjs.com/org/${scope} → Members and invite "${username}" with the owner role.\n` +
      `  2. NPM_TOKEN is a granular token without package access: generate one at https://www.npmjs.com/settings/~/tokens with "Read and write" permission on the @${scope} org's packages.\n` +
      `Then update the NPM_TOKEN secret and re-run the failed publish jobs.`,
  )
}
const list = await members.json().catch(() => [])
const names = (Array.isArray(list) ? list : (list?.members ?? [])).map((m) => (typeof m === "string" ? m : m?.username)).filter(Boolean)
if (names.length && !names.some((n) => String(n).toLowerCase() === username.toLowerCase())) {
  fail(
    `The npm account "${username}" is not a member of the @${scope} npm org (members: ${names.join(", ")}).\n` +
      `Fix: from the org owner account, open https://www.npmjs.com/org/${scope} → Members, invite "${username}" with the owner role,\n` +
      `then re-run the failed publish jobs.`,
  )
}

console.log(`npm preflight ok: "${username}" can publish @${scope}/* packages`)
