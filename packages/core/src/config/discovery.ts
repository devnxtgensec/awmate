export * as ConfigDiscovery from "./discovery.js"

import path from "path"
import { Effect } from "effect"
import { FSUtil } from "@opencode/util/fs-util"
import { Global } from "@opencode/util/global"
import { Location } from "../location.js"
import { Project } from "../project.js"
import { AbsolutePath } from "../schema.js"
import type { Options } from "../config.js"
import { ConfigHost } from "#config-host"

export const names = ["awmate.json", "awmate.jsonc"]
/** Upstream config file names, read after the AWMate names so existing projects keep working. */
export const legacyNames = ["opencode.json", "opencode.jsonc"]
export const allNames = [...names, ...legacyNames]

/** Eligible sources in priority order, including paths that may appear later. */
export interface Sources {
  readonly system?: { readonly path: AbsolutePath; readonly present: boolean }
  /** macOS MDM managed preferences plist (`ai.opencode.managed`), when one is deployed. */
  readonly preferences?: AbsolutePath
  /** Read the Windows Group Policy registry key (`HKLM\SOFTWARE\Policies\opencode`). */
  readonly registry?: boolean
  readonly global?: AbsolutePath
  readonly explicit?: AbsolutePath
  readonly direct: readonly AbsolutePath[]
  readonly project: readonly { readonly path: AbsolutePath; readonly present: boolean }[]
  readonly claude: readonly AbsolutePath[]
  readonly agents: readonly AbsolutePath[]
}

/** Platform system configuration directory (`/Library/Application Support/awmate`, `/etc/awmate`, `<root>:\ProgramData\awmate`). */
export function systemDirectory(
  platform: NodeJS.Platform = process.platform,
  windowsDirectory = ConfigHost.windowsDirectory,
) {
  if (platform === "darwin") return AbsolutePath.make("/Library/Application Support/awmate")
  // ProgramData on the drive Windows runs from, never `%ProgramData%`: whoever launches AWMate sets its environment,
  // and managed policy must not follow it.
  if (platform === "win32")
    return AbsolutePath.make(path.win32.join(path.win32.parse(windowsDirectory()).root, "ProgramData", "awmate"))
  return AbsolutePath.make("/etc/awmate")
}

/** The upstream system directory, read when the AWMate directory is absent. */
export function legacySystemDirectory(
  platform: NodeJS.Platform = process.platform,
  windowsDirectory = ConfigHost.windowsDirectory,
) {
  if (platform === "darwin") return AbsolutePath.make("/Library/Application Support/opencode")
  if (platform === "win32")
    return AbsolutePath.make(path.win32.join(path.win32.parse(windowsDirectory()).root, "ProgramData", "opencode"))
  return AbsolutePath.make("/etc/opencode")
}

/** macOS MDM managed preferences plists, most specific first; the first one present wins. */
export function preferencePaths(user: string) {
  // Anything but one path segment could point the per-user plist outside Managed Preferences.
  const safe = !!user && user !== "." && user !== ".." && !/[/\0]/.test(user)
  if (!safe)
    return [
      AbsolutePath.make("/Library/Managed Preferences/ai.awmate.managed.plist"),
      AbsolutePath.make("/Library/Managed Preferences/ai.opencode.managed.plist"),
    ]
  return [
    AbsolutePath.make(path.posix.join("/Library/Managed Preferences", user, "ai.awmate.managed.plist")),
    AbsolutePath.make("/Library/Managed Preferences/ai.awmate.managed.plist"),
    AbsolutePath.make(path.posix.join("/Library/Managed Preferences", user, "ai.opencode.managed.plist")),
    AbsolutePath.make("/Library/Managed Preferences/ai.opencode.managed.plist"),
  ]
}

// Keys macOS and MDM profiles inject into managed preferences that are not OpenCode config.
const preferenceMetadata = new Set([
  "PayloadDisplayName",
  "PayloadIdentifier",
  "PayloadType",
  "PayloadUUID",
  "PayloadVersion",
  "_manualProfile",
])

/** Removes MDM payload metadata from `plutil -convert json` output. */
export function stripPreferenceMetadata(json: string) {
  const parsed: unknown = JSON.parse(json)
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json
  return JSON.stringify(Object.fromEntries(Object.entries(parsed).filter(([key]) => !preferenceMetadata.has(key))))
}

/** Windows Group Policy key whose `Config` string value holds managed config; only administrators can write HKLM. */
export const registryKey = "HKLM\\SOFTWARE\\Policies\\opencode"

/** The project's personal config dir under the global config dir, layered above the repo's own `.opencode` dirs. */
export const overlay = Effect.fn("ConfigDiscovery.overlay")(function* (options?: Options) {
  const fs = yield* FSUtil.Service
  const global = yield* Global.Service
  const location = yield* Location.Service
  if (options?.global === false || options?.project === false || location.project.id === Project.ID.global) return
  const directory = AbsolutePath.make(path.join(global.config, "project", location.project.id))
  return { path: directory, present: yield* fs.isDir(directory) }
})

export const discover = Effect.fn("ConfigDiscovery.discover")(function* (options?: Options) {
  const fs = yield* FSUtil.Service
  const global = yield* Global.Service
  const location = yield* Location.Service
  const system = yield* Effect.gen(function* () {
    if (options?.system === false) return undefined
    if (typeof options?.system === "string") return AbsolutePath.make(path.resolve(options.system))
    const preferred = systemDirectory()
    if (yield* fs.isDir(preferred).pipe(Effect.orElseSucceed(() => false))) return preferred
    const legacy = legacySystemDirectory()
    if (yield* fs.isDir(legacy).pipe(Effect.orElseSucceed(() => false))) return legacy
    return preferred
  })
  const globalDirectory = AbsolutePath.make(global.config)
  const globalAgentsDirectory = AbsolutePath.make(path.join(global.home, ".agents"))
  const globalClaudeDirectory = AbsolutePath.make(path.join(global.home, ".claude"))
  const configDirectories = [...(system ? [system] : []), globalDirectory]
  const globalRoots = yield* Effect.forEach(
    [...configDirectories, globalClaudeDirectory, globalAgentsDirectory],
    (item) => fs.resolve(item),
    { concurrency: "unbounded" },
  )
  const current = yield* fs.resolve(location.directory)
  // The global config dir is also the server's base configuration location, so it reads its own nested
  // project entries but never its ancestors'.
  const directories =
    options?.project === false
      ? []
      : globalRoots.slice(0, configDirectories.length).includes(current)
        ? [location.directory]
        : yield* fs.up({ targets: ["."], start: location.directory }).pipe(Effect.orDie)
  // Modified for AWMate: read `.awmate` first and keep `.opencode` as a fallback for existing projects.
  const candidates = [".claude", ".agents", ".awmate", ".opencode", ...legacyNames.toReversed(), ...names.toReversed()]
  const discovered = yield* Effect.forEach(
    directories,
    (directory) =>
      Effect.gen(function* () {
        // Resolve the parent too: missing children must honor symlinked global roots.
        const parent = directory === location.directory ? current : yield* fs.resolve(directory)
        // One directory listing skips realpath and stat on absent candidates; sandboxes that deny
        // listing an ancestor fall back to probing each candidate directly.
        const entries = yield* fs.readDirectory(parent).pipe(
          Effect.map((list) => new Set(list.map((entry) => entry.toLowerCase()))),
          Effect.orElseSucceed(() => undefined),
        )
        return yield* Effect.forEach(
          candidates,
          (name) => {
            const item = AbsolutePath.make(path.join(directory, name))
            if (entries && !entries.has(name.toLowerCase())) {
              return Effect.succeed({ item, resolved: path.resolve(parent, name), missing: true })
            }
            return fs
              .resolve(path.join(parent, name))
              .pipe(Effect.map((resolved) => ({ item, resolved, missing: false })))
          },
          { concurrency: "unbounded" },
        )
      }),
    { concurrency: "unbounded" },
  ).pipe(
    Effect.map((items) => items.flat()),
    Effect.orDie,
  )

  const globalEnabled = options?.global !== false
  const globalFiles = yield* Effect.forEach(
    configDirectories.flatMap((directory) => allNames.map((name) => path.join(directory, name))),
    (file) => fs.resolve(file),
    { concurrency: "unbounded" },
  )
  // Global sources must not re-enter through the project walk.
  const visibleEntries = discovered.filter((entry) =>
    globalEnabled
      ? !globalRoots.includes(entry.resolved) && !globalFiles.includes(entry.resolved)
      : !globalRoots.some((root) => entry.resolved === root || entry.resolved.startsWith(root + path.sep)),
  )
  const visible = visibleEntries.map((entry) => entry.item)

  // A custom system directory replaces platform discovery, so it also skips host MDM preferences and Group Policy.
  const platformManaged = globalEnabled && (options?.system ?? true) === true
  const preferences =
    platformManaged && process.platform === "darwin"
      ? (yield* Effect.filter(preferencePaths(ConfigHost.userName()), fs.isFile)).at(0)
      : undefined

  return {
    system: globalEnabled && system ? { path: system, present: yield* fs.isDir(system) } : undefined,
    preferences,
    registry: platformManaged && process.platform === "win32",
    global: globalEnabled ? globalDirectory : undefined,
    explicit: options?.file ? AbsolutePath.make(path.resolve(options.file)) : undefined,
    direct: visible
      .filter((item) => ![".agents", ".claude", ".awmate", ".opencode"].includes(path.basename(item)))
      .toReversed(),
    project: yield* Effect.forEach(
      visibleEntries
        .filter((entry) => [".awmate", ".opencode"].includes(path.basename(entry.item)))
        .toReversed(),
      (entry) =>
        entry.missing
          ? Effect.succeed({ path: entry.item, present: false })
          : fs.isDir(entry.item).pipe(Effect.map((present) => ({ path: entry.item, present }))),
      { concurrency: "unbounded" },
    ),
    claude:
      options?.claude === false
        ? []
        : [
            ...new Set([
              ...(globalEnabled ? [globalClaudeDirectory] : []),
              ...visible.filter((item) => path.basename(item) === ".claude").toReversed(),
            ]),
          ],
    agents: [
      ...new Set([
        ...(globalEnabled ? [globalAgentsDirectory] : []),
        ...visible.filter((item) => path.basename(item) === ".agents").toReversed(),
      ]),
    ],
  } satisfies Sources
})
