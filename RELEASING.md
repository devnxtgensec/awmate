# Releasing AWMate

Every push to `main` triggers **AWMate Windows release** (`.github/workflows/awmate-release.yml`).
Each run bumps the version from the last published `latest.yml` and ships everything: GitHub
release assets, the Windows installer with auto-update, macOS desktop zips, Linux packages, CLI
binaries for all targets, the npm packages, and the Homebrew tap. The concurrency group cancels
older in-flight runs — never push twice in quick succession expecting both to finish.

## Pre-push checklist (run before every push)

1. `bun run check` green from the repository root.
2. Changes verified locally (dev app or targeted tests) — never push to "see if CI likes it".
3. Working tree clean except what you intend to ship; no scratch files (`packages/app/e2e/_tmp-*`, …).
4. AWMate seams intact if the push merges upstream code (branding, gateway defaults, release workflow).

## Secrets the release needs (Settings → Secrets and variables → Actions)

| Secret | Used by | Fails when |
|---|---|---|
| `NPM_TOKEN` | `publish-npm`, `publish-npm-darwin` | expired/revoked, or its npm account is not a member of the `awmate` org (registry returns **404**, not 403, on publish) |
| `TAP_TOKEN` | `update-homebrew` | expired, or lost push access to `devnxtgensec/homebrew-tap` (job is `continue-on-error`; a stale tap formula is the symptom) |
| `MACOS_SIGNING_*` | macOS jobs | unset is fine — builds stay unsigned by design |

The `npm-preflight` job validates `NPM_TOKEN` about two minutes into every release (token valid +
account is in the `awmate` org), so a broken token fails the run early with the fix in the log —
not 40 minutes in.

## Failure playbook

- **`npm-preflight` failed** — follow its message: renew the token or (re-)add the account to the
  `awmate` npm org with the owner role, update the `NPM_TOKEN` secret, then **Re-run failed jobs**
  on the run. Nothing else needs rebuilding; the preflight is the only failed job.
- **`publish-npm` / `publish-npm-darwin` failed with E404 on `PUT @awmate/...`** — same root cause
  as above (the error text now explains it inline). After fixing the secret, re-run failed jobs;
  already-published packages from the partial attempt are detected and skipped.
- **macOS jobs lost by the hosted fleet** — `AWMate release retry` re-runs cancelled jobs
  automatically (twice max). Genuine failures are never auto-retried.
- **Everything green except npm** — the GitHub release, installers, and tap are already complete;
  fixing npm and re-running failed jobs finishes the release without a new version bump.

## After the release

- `update-homebrew` refreshes `Formula/awmate.rb` (CLI) and `Casks/awmate.rb` (desktop app) from
  the release checksums. If npm publish was fixed *after* the run, the cask/formula job may have
  been skipped — run `node script/update-homebrew.mjs` with `VERSION`/`TAP_TOKEN` set, or copy the
  checksums from the release assets.
- Verify the download page (`/api/downloads`) reports the new assets, and the site's version pins
  if any were updated.
