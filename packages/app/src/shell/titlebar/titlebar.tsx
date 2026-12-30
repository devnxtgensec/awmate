import { createEffect, createMemo, createSignal, Match, on, onCleanup, onMount, Show, Switch, untrack } from "solid-js"
import { Portal } from "solid-js/web"
import { useLocation } from "@solidjs/router"
import { uuid } from "@opencode/util/uuid"
import { useDialog } from "@opencode/ui/context/dialog"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { Keybind } from "@opencode/ui/keybind"
import { Tooltip } from "@opencode/ui/tooltip"
import { Menu } from "@opencode/ui/menu"

import { useLayout } from "@/shell/state/layout"
import { usePlatform, type AWMateAccount } from "@/runtime/platform/platform"
import { useCommand } from "@/shell/commands/command"
import { useLanguage } from "@/runtime/i18n/language"
import { useSettings } from "@/settings/model"
import { WindowsAppMenu } from "./windows-menu"
import { createTitlebarHistory } from "./history"
import { TitlebarTabStrip } from "@/shell/titlebar/tab-strip"
import { macVerticalTrafficLights, SidebarToggle } from "@/shell/sidebar-toggle"
import { SidebarInbox } from "@/shell/titlebar/inbox"
import { SidebarOrganized } from "@/shell/titlebar/sidebar-organized"
import { makeEventListener } from "@solid-primitives/event-listener"
import { createMediaQuery } from "@solid-primitives/media"
import { readSessionTabsRemovedDetail, SESSION_TABS_REMOVED_EVENT } from "@/shell/titlebar/session-events"
import { useGlobal } from "@/runtime/server/runtime"
import { ServerConnection } from "@/runtime/server/registry"
import { tabKey, useTabs } from "@/shell/tabs/tabs"
import type { ComposerState } from "@/composer/persistence"
import "./titlebar.css"
import { MobileDrawer, MobileDrawerContent, MobileDrawerLabel, MobileDrawerTrigger } from "@/shell/mobile-drawer"
import { sessionTabTitle } from "./tab-title"
import { SessionTabAvatarView } from "@/shell/layout/session-tab-avatar"
import { useSessionTabAvatarState } from "@/shell/layout/project-avatar-state"
import { ActivityRing } from "@opencode/ui/activity-ring"
import { RecentlyClosedTabsMenu } from "./recently-closed-tabs-menu"
import { useSettingsDialog } from "@/settings/command"
import { TitlebarItems, useTitlebarItems } from "@/runtime/plugin/titlebar-items"
import { createRouteTabSync } from "./route-sync"
import {
  INITIAL_MOBILE_TABS_STATE,
  selectMobileTabsOpen,
  transitionMobileTabs,
  type MobileTabsEvent,
} from "./mobile-tabs-machine"

export const newTabCommand = { id: "tab.new", keybind: "mod+t,mod+n" }

/** Search projects: a draft searches in place; everywhere else it opens a new draft with the project picker open. */
export const projectSearchCommand = { id: "project.select", keybind: "mod+shift+o" }

export const goBackCommand = { id: "common.goBack", keybind: "mod+[" }

export const goForwardCommand = { id: "common.goForward", keybind: "mod+]" }

const titlebarHeight = 36

const windowsTitlebarHeight = 44 // Includes the content inset; matches the native Windows overlay.

const minTitlebarZoom = 0.25

const windowsControlsBaseWidth = 138 // 3 native Windows caption buttons at 46px each.

const macTrafficLightsBaseWidth = 74

const macTrafficLightsTopClearance = 28

// iOS blurs page content just below the status bar in Home Screen web apps, so with a top safe area the phone
// titlebar row stays 16px clear of it, as ChatGPT's phone header does. Without one, 8px matches the content gap below.
const mobileTopClearance = "max(8px, min(16px, env(safe-area-inset-top, 0px) * 1000))"

export function Titlebar(props: { verticalTabs?: { mount?: HTMLElement } }) {
  const platform = usePlatform()
  const command = useCommand()
  const language = useLanguage()
  const settings = useSettings()

  const accountInitials = () => {
    const account = awmateAccount()
    const words = (account?.name.trim() || account?.email.split("@")[0] || "AW").split(/\s+/u)

    return (words.length > 1 ? [...words[0]][0] + [...words[words.length - 1]][0] : [...words[0]].slice(0, 2).join("")).toLocaleUpperCase()
  }

  const [awmateAccount, setAWMateAccount] = createSignal<AWMateAccount>()
  const [awmateAuthBusy, setAWMateAuthBusy] = createSignal(false)
  const [awmateAuthError, setAWMateAuthError] = createSignal("")

  onMount(() => {
    const refresh = () => void platform.awmateAuthStatus?.().then(setAWMateAccount).catch(error => setAWMateAuthError(String(error)))
    refresh()
    window.addEventListener("focus", refresh)
    // Keep the plan balance live while the gateway burns credits: a top-up in the
    // browser shows in the titlebar within ~5s of the user looking at the app.
    // While the window is in the background nobody can see the balance, so the
    // cadence backs off to a minute and the focus listener covers the switch back.
    let timer: number | undefined
    const schedule = () => {
      refresh()
      timer = window.setTimeout(schedule, document.hasFocus() ? 5_000 : 60_000)
    }
    schedule()
    onCleanup(() => {
      window.removeEventListener("focus", refresh)
      if (timer !== undefined) window.clearTimeout(timer)
    })
  })

  // Modified for AWMate: both sidebar Settings entries share the beta notice.
  const betaSettings = (label: string) => {
    const [active, setActive] = createSignal(false)

    return <Menu.Item closeOnSelect={false} onPointerEnter={() => setActive(true)} onPointerLeave={() => setActive(false)}
      onFocus={() => setActive(true)} onBlur={() => setActive(false)} onSelect={() => setActive(true)}>
      <Icon name="settings-gear" size="small" />
      <span>{label}</span>
      <Show when={active()}><span class="ms-auto ps-3 text-xs text-v2-text-text-muted">Still under beta</span></Show>
    </Menu.Item>
  }

  const openSettings = useSettingsDialog()
  const dialog = useDialog()
  const location = useLocation()
  const mobile = createMediaQuery("(max-width: 767px)")
  const bottom = createMemo(() => mobile() && settings.general.mobileTitlebarPosition() === "bottom")
  const mobileTop = createMemo(() => platform.platform === "web" && mobile() && !bottom())

  const mac = createMemo(() => platform.platform === "desktop" && platform.os === "macos")
  const windows = createMemo(() => platform.platform === "desktop" && platform.os === "windows")
  const linux = createMemo(() => platform.platform === "desktop" && platform.os === "linux")
  const macTrafficLights = createMemo(() => mac() && !platform.windowFullscreen?.())
  const macVerticalTabs = createMemo(() => mac() && !!props.verticalTabs)
  const zoom = () => platform.webviewZoom?.() ?? 1
  const titlebarZoom = () => (windows() ? Math.max(zoom(), minTitlebarZoom) : zoom())

  const minHeight = () => {
    if (mac()) return `${titlebarHeight / zoom()}px`

    if (windows()) return `env(titlebar-area-height, ${windowsTitlebarHeight / Math.min(titlebarZoom(), 1)}px)`

    return undefined
  }

  const windowsControlsWidth = () => `${windowsControlsBaseWidth / Math.max(titlebarZoom(), 1)}px`

  let titlebarRow!: HTMLDivElement

  // Native buttons stay 14pt tall while the renderer scales. The tabs center in the row's padded content box.
  createEffect(() => {
    if (!mac()) return

    const scale = zoom()

    if (macVerticalTabs()) {
      void platform.setTrafficLightsPosition?.(macVerticalTrafficLights(scale))

      return
    }

    // The native buttons stay at the window's top edge when a narrow window moves the titlebar row to the bottom.
    if (bottom()) {
      void platform.setTrafficLightsPosition?.({ x: 14, y: 14 })

      return
    }

    const frame = requestAnimationFrame(() => {
      const bounds = titlebarRow.getBoundingClientRect()

      const style = getComputedStyle(titlebarRow)

      void platform.setTrafficLightsPosition?.({
        x: 14,
        y:
          (bounds.top + (bounds.height + parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / 2) * scale -
          7,
      })
    })

    onCleanup(() => cancelAnimationFrame(frame))
  })

  const history = createTitlebarHistory()
  const path = () => `${location.pathname}${location.search}${location.hash}`

  const titlebarItems = useTitlebarItems()
  const hideVerticalTitlebar = createMemo(() => !!props.verticalTabs && !windows())

  command.register(() => [
    {
      ...goBackCommand,
      title: language.t("common.goBack"),
      category: language.t("command.category.view"),
      onSelect: history.back,
    },
    {
      ...goForwardCommand,
      title: language.t("common.goForward"),
      category: language.t("command.category.view"),
      onSelect: history.forward,
    },
  ])

  return (
    <header
      data-slot="titlebar-v2"
      hidden={hideVerticalTitlebar()}
      classList={{
        "shrink-0 relative flex flex-row h-9 bg-v2-background-bg-deep overflow-visible": true,
        "order-last": bottom(),
      }}
      style={{
        height:
          platform.platform === "web"
            ? bottom()
              ? "calc(28px + max(8px, var(--shell-safe-area-bottom, var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))))"
              : mobileTop()
                ? `calc(28px + ${mobileTopClearance} + env(safe-area-inset-top, 0px))`
                : "calc(28px + max(8px, env(safe-area-inset-top, 0px)))"
            : undefined,
        "padding-top": bottom()
          ? "0px"
          : mobileTop()
            ? `calc(${mobileTopClearance} + env(safe-area-inset-top, 0px))`
            : "env(safe-area-inset-top, 0px)",
        // A docked composer touch bar below takes over the safe area.
        "padding-bottom": bottom()
          ? "var(--shell-safe-area-bottom, var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))"
          : "0px",
        "min-height": minHeight(),
        // Keep native macOS traffic lights clear even when the desktop window is narrow.
        "padding-left": macTrafficLights() ? `${macTrafficLightsBaseWidth / zoom()}px` : 0,
        width: windows() ? `env(titlebar-area-width, calc(100vw - ${windowsControlsWidth()}))` : undefined,
        "max-width": windows() ? `env(titlebar-area-width, calc(100vw - ${windowsControlsWidth()}))` : undefined,
        // Native Windows caption controls remain on the physical right in both writing directions.
        "margin-right": windows() ? "auto" : undefined,
      }}
      data-tauri-drag-region
    >
      <Switch>
        <Match when>
          {(_) => {
            const layout = useLayout()
            const global = useGlobal()

            const tabs = useTabs()
            const tabsStore = tabs.store

            createEffect(() => {
              if (
                settings.appearance.tabLayout() === "vertical" &&
                settings.general.sidebarOrganize() === "projects" &&
                !mobile()
              )
                return

              if (tabs.preview()) tabs.keepPreview()
            })
            const tabsStoreActions = tabs

            const routeSync = createRouteTabSync()
            const preparing = routeSync.preparing
            const session = routeSync.session
            const currentTab = routeSync.currentTab

            makeEventListener(window, SESSION_TABS_REMOVED_EVENT, (event) => {
              const detail = readSessionTabsRemovedDetail(event)

              if (!detail) return
              tabsStoreActions.removeSessions(detail)
            })

            /** Opens draft `draftID` for the current context. Returns false when there is nothing to open it in. */
            const openDraft = (draftID: string) => {
              const route = layout.route()

              switch (route.type) {
                case "session": {
                  const pending = tabs.pendingSession(route.server, route.sessionId)

                  if (pending) {
                    const model = tabs.stateValue<ComposerState>(pending.draft, "prompt")?.model.current()
                    void tabs.newDraft({ server: route.server, directory: pending.draft.directory, draftID }, "", model)

                    return true
                  }

                  const activeSession = session()

                  if (!activeSession) return false

                  const sessionTab = {
                    type: "session" as const,
                    server: route.server,
                    sessionId: activeSession.id,
                  }

                  const model = tabs.stateValue<ComposerState>(sessionTab, "prompt")?.model.current()
                  void tabs.newDraft(
                    { server: sessionTab.server, directory: activeSession.location.directory, draftID },
                    "",
                    model,
                  )

                  return true
                }

                case "draft": {
                  const activeTab = currentTab()

                  if (activeTab?.type !== "draft") return false

                  const model = tabs.stateValue<ComposerState>(activeTab, "prompt")?.model.current()
                  void tabs.newDraft({ server: activeTab.server, directory: activeTab.directory, draftID }, "", model)

                  return true
                }

                case "automations":
                case "settings":
                case "connect":
                case "components":
                case "home": {
                  const selection = layout.home.selection()

                  const conn =
                    global.servers.list().find((item) => ServerConnection.key(item) === selection.server) ??
                    global.servers.list()[0]

                  const projects = conn ? global.serverCtx(ServerConnection.key(conn))?.projects : undefined

                  const project =
                    projects?.list().find((item) => item.worktree === selection.directory) ??
                    projects?.last() ??
                    projects?.list()[0]

                  if (conn && project) {
                    void tabs.newDraft({ server: ServerConnection.key(conn), directory: project.worktree, draftID }, "")

                    return true
                  }

                  return false
                }
              }
            }

            const openNewTab = () => openDraft(uuid())

            const verticalTabStrip = (highlightActive?: () => boolean, onNavigate?: () => void) => (
              <TitlebarTabStrip
                orientation="vertical"
                highlightActive={highlightActive?.()}
                tabs={tabsStore}
                currentTab={currentTab()}
                onNavigate={(tab, el) => {
                  onNavigate?.()
                  tabs.select(tab)
                  el?.scrollIntoView({ behavior: "instant", block: "nearest" })
                }}
                onClose={(tab) => {
                  const index = tabsStore.findIndex((item) => tabKey(item) === tabKey(tab))

                  if (index !== -1) tabsStoreActions.closeTab(index)
                }}
                onCloseTabs={(items, keep) => tabsStoreActions.closeTabs(items.map(tabKey), keep)}
                onReorder={(keys) => tabsStoreActions.reorder(keys)}
              />
            )

            const searchButton = (vertical = false) => (
              <Show
                when={vertical}
                fallback={
                  <Tooltip
                    placement="bottom"
                    value={
                      <>
                        {language.t("command.session.search")}
                        <Keybind keys={command.keybindParts("sessions.search")} variant="neutral" />
                      </>
                    }
                    class="shrink-0"
                  >
                    <IconButton
                      type="button"
                      variant="ghost-muted"
                      size="large"
                      class="!w-9 shrink-0"
                      icon={<Icon name="magnifying-glass" />}
                      onClick={() => command.trigger("sessions.search")}
                      aria-label={language.t("command.session.search")}
                    />
                  </Tooltip>
                }
              >
                <button
                  type="button"
                  data-titlebar-tab-action
                  data-action="vertical-tabs-search"
                  title={language.t("command.session.search")}
                  aria-label={language.t("command.session.search")}
                  class="flex h-7 w-full items-center justify-center rounded-md hover:bg-v2-background-bg-layer-02"
                  onClick={() => command.trigger("sessions.search")}
                >
                  <Icon name="magnifying-glass" />
                </button>
              </Show>
            )

            const toggleAutomations = () =>
              tabs.toggleAutomations({ automations: layout.route().type === "automations", current: currentTab() })

            const automationsButton = (vertical = false) => (
              <Show
                when={vertical}
                fallback={
                  <Tooltip placement="bottom" value={language.t("automations.title")} class="shrink-0">
                    <IconButton
                      type="button"
                      variant="ghost-muted"
                      size="large"
                      class="!w-9 shrink-0"
                      icon={<Icon name="clock" />}
                      state={layout.route().type === "automations" ? "pressed" : undefined}
                      onClick={toggleAutomations}
                      aria-label={language.t("automations.title")}
                      aria-pressed={layout.route().type === "automations"}
                    />
                  </Tooltip>
                }
              >
                <Tooltip placement="bottom" value={language.t("automations.title")}>
                  <IconButton
                    type="button"
                    variant="ghost-muted"
                    size="large"
                    class="!w-7 shrink-0"
                    icon={<Icon name="clock" />}
                    state={layout.route().type === "automations" ? "pressed" : undefined}
                    onClick={toggleAutomations}
                    aria-label={language.t("automations.title")}
                    aria-pressed={layout.route().type === "automations"}
                  />
                </Tooltip>
              </Show>
            )

            // "Modified for AWMate": remove the Home shortcut; project folders are the navigation root.
            command.register("titlebar-home", () => [
              {
                id: "automations.open",
                title: language.t("automations.title"),
                category: language.t("command.category.view"),
                onSelect: toggleAutomations,
              },
              {
                id: "sessions.search",
                title: language.t("command.session.search"),
                category: language.t("command.category.session"),
                keybind: "mod+shift+f",
                onSelect: async () => {
                  const { DialogSessionSearch } = await import("@/shell/commands/session-search")
                  void dialog.show(() => <DialogSessionSearch />)
                },
              },
            ])

            command.register("tabs", () => {
              const current = currentTab()

              const closeCurrent = () => {
                if (current === tabs.preview()) {
                  tabs.closePreview()

                  return
                }

                tabsStoreActions.closeTab(tabsStore.findIndex((tab) => current === tab))
              }

              return [
                {
                  ...newTabCommand,
                  category: "tab",
                  title: language.t("command.session.new"),
                  hidden: true,
                  onSelect: openNewTab,
                },
                current && {
                  id: "tab.close",
                  category: "tab",
                  title: language.t("command.tab.close"),
                  keybind: "mod+w",
                  hidden: true,
                  onSelect: closeCurrent,
                },
                current && {
                  id: "tab.closeSession",
                  category: "tab",
                  title: language.t("command.tab.closeSession"),
                  keybind: "mod+alt+w",
                  onSelect: closeCurrent,
                },
                {
                  id: "tab.reopenClosed",
                  category: language.t("command.category.file"),
                  title: language.t("command.tab.reopenClosed"),
                  keybind: "mod+shift+t",
                  onSelect: () => tabsStoreActions.reopenClosedTab(),
                },
              ].filter((v) => v !== undefined)
            })

            // A draft registers this command under the same key and shadows it while mounted, searching projects in place.
            // Sharing the key, not checking the route, keeps exactly one owner while the router commits a transition.
            command.register(projectSearchCommand.id, () => [
              {
                ...projectSearchCommand,
                title: language.t("session.new.project.search"),
                category: language.t("command.category.project"),
                onSelect: () => {
                  const draftID = uuid()

                  if (openDraft(draftID)) layout.draft.projectSearch.request(draftID)
                },
              },
            ])

            const [mobileTabsState, setMobileTabsState] = createSignal(INITIAL_MOBILE_TABS_STATE)
            let closeTimer: ReturnType<typeof setTimeout> | undefined

            const dispatchMobileTabs = (event: MobileTabsEvent) => {
              const previous = untrack(mobileTabsState)
              const next = transitionMobileTabs(previous, event)

              if (next.state !== previous) setMobileTabsState(next.state)
              next.effects.forEach((effect) => {
                if (effect.type === "settings.open") return openSettings()
                clearTimeout(closeTimer)
                closeTimer = undefined

                if (effect.type === "timer.clear") return
                const attempt = effect.attempt
                closeTimer = setTimeout(
                  () => dispatchMobileTabs({ type: "close.timed-out", attempt }),
                  effect.timeoutMs,
                )
              })
            }

            const closeMobileTabs = () => dispatchMobileTabs({ type: "close" })

            // The current tab's project avatar stays put; while it works, its activity ring shows beside the tab count.
            const currentStatus = useSessionTabAvatarState(
              () => currentTab()?.server,
              () => session()?.id ?? "",
              () => true,
            )

            const currentProject = createMemo(() => {
              const tab = currentTab()
              const value = session()

              if (!tab || !value) return

              return global.serverCtx(tab.server)?.projects.forSession(value)
            })

            const currentTitle = () => {
              const tab = currentTab()

              if (!tab) return language.t("home.title")

              if (tab.type === "draft") return language.t("session.tab.session")
              const value = session()

              return sessionTabTitle(
                value ? value.title : tabs.info[tabKey(tab)]?.title,
                language.t("session.tab.session"),
              )
            }

            createEffect(on(path, () => dispatchMobileTabs({ type: "route.changed" }), { defer: true }))
            createEffect(
              on(mobile, (value) => dispatchMobileTabs({ type: "viewport.changed", mobile: value }), { defer: true }),
            )
            onCleanup(() => dispatchMobileTabs({ type: "disposed" }))

            return (
              <div
                ref={titlebarRow}
                class="h-full flex-1 overflow-hidden flex flex-row items-center gap-1.5 px-2 md:pe-3"
                classList={{
                  "pt-[max(0px,calc(8px-env(safe-area-inset-top,0px)))]": !bottom() && !windows() && !mobileTop(),
                  "pb-[max(0px,calc(8px-var(--shell-safe-area-bottom,var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))))]":
                    bottom(),
                  "pl-2.5": macTrafficLights(),
                  // "Modified for AWMate": align the navigation controls with the sidebar icons.
                  "ps-[calc(var(--sidebar-inset-start)-2px)]": windows() && !!props.verticalTabs,
                  "ps-3.5": windows() && !props.verticalTabs,
                }}
              >
                <Show when={windows()}>
                  {/* "Modified for AWMate": place navigation and sidebar controls before the desktop menubar. */}
                  <IconButton
                    variant="ghost-muted"
                    size="large"
                    class="shrink-0 [app-region:no-drag]"
                    icon={<Icon name="arrow-left" />}
                    aria-label={language.t("common.goBack")}
                    onClick={history.back}
                  />
                  <IconButton
                    variant="ghost-muted"
                    size="large"
                    class="shrink-0 [app-region:no-drag]"
                    icon={<Icon name="arrow-right" />}
                    aria-label={language.t("common.goForward")}
                    onClick={history.forward}
                  />
                  <SidebarToggle />
                </Show>
                <Show when={windows() || linux()}>
                  <WindowsAppMenu command={command} platform={platform} />
                </Show>
                <Show when={!mobile() && !props.verticalTabs}>
                  <div class="flex shrink-0 items-center gap-0.5">
                    {searchButton()}
                    {automationsButton()}
                  </div>
                </Show>

                <Show
                  when={!mobile()}
                  fallback={
                    <MobileDrawer
                      open={selectMobileTabsOpen(mobileTabsState())}
                      onOpenChange={(open) => dispatchMobileTabs({ type: "drawer.changed", open })}
                      onContentPresentChange={(present) => dispatchMobileTabs({ type: "content.present", present })}
                    >
                      <MobileDrawerTrigger
                        data-slot="mobile-tabs-trigger"
                        class="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-[6px] px-2 text-[13px] leading-4 text-v2-text-text-base focus-visible:outline-none [app-region:no-drag]"
                        aria-label={language.t("titlebar.tabs")}
                      >
                        <Show when={currentTab()} fallback={<Icon name="grid-plus" class="shrink-0" />}>
                          {(tab) => (
                            <span
                              data-slot="project-avatar-slot"
                              class="flex size-4 shrink-0 items-center justify-center"
                            >
                              <Show
                                when={session()}
                                fallback={
                                  tab().type === "draft" ? (
                                    <Icon name="edit" />
                                  ) : (
                                    <span
                                      class="block size-4 rounded-[3px] border border-v2-border-border-muted"
                                      aria-hidden="true"
                                    />
                                  )
                                }
                              >
                                {(value) => (
                                  <SessionTabAvatarView
                                    project={currentProject()}
                                    directory={value().location.directory}
                                    unread={currentStatus.unread() && !currentStatus.loading()}
                                  />
                                )}
                              </Show>
                            </span>
                          )}
                        </Show>
                        <span data-slot="mobile-tab-title" dir="auto" class="min-w-0 flex-1 truncate text-start">
                          {currentTitle()}
                        </span>
                        <Show when={preparing() || currentStatus.loading()}>
                          <ActivityRing />
                        </Show>
                        <span class="shrink-0 text-v2-text-text-muted">{tabsStore.length}</span>
                      </MobileDrawerTrigger>
                      <MobileDrawerContent>
                        <MobileDrawerLabel class="sr-only">{language.t("titlebar.tabs")}</MobileDrawerLabel>
                        <div data-slot="mobile-tabs-drawer" data-corvu-no-drag>
                          <div data-slot="mobile-tabs-drawer-list">
                            <TitlebarTabStrip
                              orientation="vertical"
                              tabs={tabsStore}
                              currentTab={currentTab()}
                              onNavigate={(tab) => {
                                tabs.select(tab)
                                closeMobileTabs()
                              }}
                              onClose={(tab) => {
                                const index = tabsStore.findIndex((item) => tabKey(item) === tabKey(tab))

                                if (index !== -1) tabsStoreActions.closeTab(index)
                              }}
                              onCloseTabs={(items, keep) => tabsStoreActions.closeTabs(items.map(tabKey), keep)}
                              onReorder={(keys) => tabsStoreActions.reorder(keys)}
                            />
                          </div>
                          <button
                            type="button"
                            data-action="mobile-tabs-new-session"
                            class="flex h-7 w-full shrink-0 items-center gap-2 rounded-[6px] px-2 text-[13px] leading-4 text-v2-text-text-base hover:bg-v2-background-bg-layer-02 focus-visible:outline-none focus-visible:bg-v2-background-bg-layer-02"
                            onClick={() => {
                              openNewTab()
                              closeMobileTabs()
                            }}
                          >
                            <Icon name="plus" />
                            {language.t("command.session.new")}
                          </button>
                          <div class="flex shrink-0 flex-col gap-1 border-t border-v2-border-border-muted pt-2">
                            <div class="flex items-center gap-1">
                              <button
                                type="button"
                                data-action="mobile-tabs-settings"
                                class="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-[6px] px-2 text-[13px] leading-4 text-v2-text-text-faint hover:bg-v2-background-bg-layer-02 focus-visible:outline-none focus-visible:bg-v2-background-bg-layer-02"
                                onClick={() => dispatchMobileTabs({ type: "settings.requested" })}
                              >
                                <Icon name="settings-gear" size="small" />
                                {language.t("sidebar.settings")}
                              </button>
                              <button
                                type="button"
                                data-action="mobile-tabs-help"
                                class="flex h-7 shrink-0 items-center gap-2 rounded-[6px] px-2 text-[13px] leading-4 text-v2-text-text-faint hover:bg-v2-background-bg-layer-02 focus-visible:outline-none focus-visible:bg-v2-background-bg-layer-02"
                                onClick={() => {
                                  closeMobileTabs()
                                  platform.openExternal(import.meta.env.AWMATE_BUILD === "true" ? "https://awmate.nxtgensec.org" : "https://opencode.ai/desktop-feedback")
                                }}
                              >
                                <Icon name="help" size="small" />
                                {language.t("sidebar.help")}
                              </button>
                            </div>
                          </div>
                        </div>
                      </MobileDrawerContent>
                    </MobileDrawer>
                  }
                >
                  <Show
                    when={props.verticalTabs}
                    fallback={
                      <>
                        <TitlebarTabStrip
                          tabs={tabsStore}
                          currentTab={currentTab()}
                          onNavigate={(tab, el) => {
                            tabs.select(tab)
                            el?.scrollIntoView({ behavior: "instant" })
                          }}
                          onClose={(tab) => {
                            const index = tabsStore.findIndex((item) => tabKey(item) === tabKey(tab))

                            if (index !== -1) tabsStoreActions.closeTab(index)
                          }}
                          onCloseTabs={(items, keep) => tabsStoreActions.closeTabs(items.map(tabKey), keep)}
                          onReorder={(keys) => tabsStoreActions.reorder(keys)}
                        />
                        <RecentlyClosedTabsMenu
                          onNewTab={openNewTab}
                          tooltip={
                            <>
                              {language.t("command.session.new")}
                              <Keybind keys={command.keybindParts("tab.new")} variant="neutral" />
                            </>
                          }
                        />
                      </>
                    }
                  >
                    {(vertical) => (
                      <Show when={vertical().mount} keyed>
                        {(mount) => (
                          <Portal
                            mount={mount}
                            ref={(element) => (element.className = "flex size-full min-h-0 flex-col")}
                          >
                            <Show when={!windows()}>
                              {/* "Modified for AWMate": keep the sidebar toggle without a Home navigation row. */}
                              <div
                                data-slot="sidebar-header"
                                class="mb-0.5 flex h-12 w-full shrink-0 items-center gap-2"
                                style={{
                                  "min-height": macVerticalTabs()
                                    ? `${macTrafficLightsTopClearance / zoom()}px`
                                    : undefined,
                                }}
                                data-tauri-drag-region
                              >
                                <Show when={macTrafficLights()}>
                                  {/* The sidebar's start padding already covers part of the traffic lights. */}
                                  <div
                                    class="shrink-0"
                                    style={{
                                      width: `calc(${macVerticalTrafficLights(zoom()).width / zoom()}px - var(--sidebar-inset-start))`,
                                    }}
                                    aria-hidden="true"
                                  />
                                </Show>
                                <div class="flex-1" />
                                <SidebarToggle handoff="out" />
                              </div>
                            </Show>
                            {/* Modified for AWMate: sidebar header and chat shortcut. */}
                            <div class="mb-2 flex h-10 w-full shrink-0 items-center gap-1 px-1">
                              <span class="me-auto truncate px-1 text-[17px] font-semibold">AWMate</span>
                              <div class="flex shrink-0 items-center gap-0.5">
                                {searchButton(true)}
                                {automationsButton(true)}
                              </div>
                            </div>
                              <RecentlyClosedTabsMenu
                                vertical
                                onNewTab={openNewTab}
                                keybind={command.keybindParts("tab.new")}
                              />
                            <div class="h-4 w-full shrink-0" aria-hidden="true" />
                            <div class="flex min-h-0 flex-1 flex-col gap-1">
                              <Show
                                when={settings.appearance.tabLayout() === "inbox"}
                                fallback={
                                  <Show
                                    when={settings.general.sidebarOrganize() === "projects"}
                                    fallback={verticalTabStrip()}
                                  >
                                    <SidebarOrganized currentTab={currentTab()} />
                                  </Show>
                                }
                              >
                                <SidebarInbox />
                              </Show>
                            </div>
                            <Show when={titlebarItems.ids().length > 0}>
                              <div data-slot="vertical-tabs-footer" class="mt-2 flex w-full shrink-0 flex-col">
                                <TitlebarItems items={titlebarItems} vertical />
                              </div>
                            </Show>
                            {/* "Modified for AWMate": show the signed-in account with gateway status, sign-in, Settings, and Help. */}
                            <div class="mt-auto w-full shrink-0 border-t border-v2-border-border-muted pt-2">
                              <Menu appearance="standard" gutter={6} modal={false} sameWidth placement="top-start">
                                <Menu.Trigger
                                  type="button"
                                  class="flex w-full items-center gap-2 rounded-lg p-2 text-start hover:bg-v2-background-bg-layer-02 focus-visible:outline-none focus-visible:bg-v2-background-bg-layer-02 [app-region:no-drag]"
                                  aria-label="AWMate account"
                                  title="Account"
                                >
                                  <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-v2-background-bg-layer-02 text-[12px] font-semibold text-v2-text-text-base">
                                    {accountInitials()}
                                  </span>
                                  <span class="flex min-w-0 flex-1 flex-col">
                                    <span class="truncate text-13-medium text-v2-text-text-base">
                                      {awmateAccount()?.name ?? "AWMate"}
                                    </span>
                                    <span class="truncate text-11-regular text-v2-text-text-muted">
                                      {awmateAccount()?.email ?? "Sign in to AWMate"}
                                    </span>
                                  </span>
                                  <Icon name="chevron-right" size="small" class="shrink-0 text-v2-icon-icon-muted" />
                                </Menu.Trigger>
                                <Menu.Portal>
                                  <Menu.Content class="awmate-account-menu !min-w-0 box-border">
                                    <div class="flex items-center gap-3 px-2 py-2">
                                      <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-v2-background-bg-layer-02 text-[12px] font-semibold text-v2-text-text-base">
                                        {accountInitials()}
                                      </span>
                                      <span class="flex min-w-0 flex-col">
                                        <span class="truncate text-13-medium text-v2-text-text-base">
                                          {awmateAccount()?.name ?? "AWMate"}
                                        </span>
                                        <span class="truncate text-11-regular text-v2-text-text-muted">
                                          {awmateAccount()?.email ?? "Not signed in"}
                                        </span>
                                      </span>
                                    </div>
                                    <Menu.Separator />
                                    <Menu.Group>
                                      <Show when={platform.awmateAuthSignIn && !awmateAccount()}>
                                        <Menu.Item
                                          onSelect={() => {
                                            setAWMateAuthBusy(true)
                                            setAWMateAuthError("")
                                            void platform
                                              .awmateAuthSignIn?.()
                                              .then(setAWMateAccount)
                                              .catch((error) => setAWMateAuthError(String(error)))
                                              .finally(() => setAWMateAuthBusy(false))
                                          }}
                                        >
                                          {awmateAuthBusy() ? "Waiting for Google sign-in…" : "Sign in with Google"}
                                        </Menu.Item>
                                      </Show>
                                      <Show when={awmateAccount()}>
                                        <Show when={awmateAccount()?.plan || awmateAccount()?.planUsage}>
                                          {/* "Modified for AWMate": the account's plan and remaining credit balance. */}
                                          <div class="mx-2 mb-1 flex flex-col gap-1.5 rounded-[6px] bg-v2-background-bg-layer-01 px-2.5 py-2">
                                            <div class="flex items-center justify-between gap-2">
                                              <span class="truncate text-11-regular text-v2-text-text-muted">
                                                {language.t("awmate.gateway.name")}
                                              </span>
                                              <span class="shrink-0 rounded-full bg-v2-background-bg-layer-02 px-2 py-0.5 text-11-regular text-v2-text-text-base">
                                                {awmateAccount()?.plan?.name ?? "Free"}
                                              </span>
                                            </div>
                                            <Show when={awmateAccount()?.planUsage} keyed>
                                              {(usage) => (
                                                <div class="flex flex-col gap-1">
                                                  <div
                                                    class="h-1 w-full overflow-hidden rounded-full bg-v2-background-bg-layer-02"
                                                    role="progressbar"
                                                    aria-valuemin={0}
                                                    aria-valuemax={usage.allowance}
                                                    aria-valuenow={usage.remaining}
                                                  >
                                                    {/* The bar drains from full as credits are spent, matching the "credits left" copy. */}
                                                    <div
                                                      class="h-full rounded-full transition-all duration-500"
                                                      classList={{
                                                        "bg-v2-state-fg-warning":
                                                          usage.remaining / Math.max(1, usage.allowance) <= 0.1,
                                                        "bg-v2-background-bg-accent":
                                                          usage.remaining / Math.max(1, usage.allowance) > 0.1,
                                                      }}
                                                      style={{ width: `${Math.min(100, (usage.remaining / Math.max(1, usage.allowance)) * 100)}%` }}
                                                    />
                                                  </div>
                                                  <span class="text-11-regular text-v2-text-text-muted">
                                                    {language.t("awmate.account.planPercent", {
                                                      percent: Math.min(
                                                        100,
                                                        Math.max(0, Math.round((usage.remaining / Math.max(1, usage.allowance)) * 100)),
                                                      ),
                                                    })}
                                                  </span>
                                                  <span class="text-11-regular text-v2-text-text-muted">
                                                    {language.t("awmate.account.usedToday", { used: usage.todayUsed })}
                                                  </span>
                                                </div>
                                              )}
                                            </Show>
                                          </div>
                                        </Show>
                                        <div class="px-2 py-1 text-11-regular text-v2-text-text-muted">
                                          {awmateAccount()?.gatewayEnabled
                                            ? "Gateway access enabled"
                                            : "Gateway access not enabled"}
                                        </div>
                                        <Menu.Item
                                          onSelect={() => {
                                            setAWMateAuthBusy(true)
                                            void platform
                                              .awmateAuthSignOut?.()
                                              .then(() => setAWMateAccount(undefined))
                                              .catch((error) => setAWMateAuthError(String(error)))
                                              .finally(() => setAWMateAuthBusy(false))
                                          }}
                                        >
                                          Sign out
                                        </Menu.Item>
                                      </Show>
                                      <Show when={awmateAuthError()}>
                                        <div class="px-2 py-1 text-11-regular text-v2-text-text-danger">
                                          {awmateAuthError()}
                                        </div>
                                      </Show>
                                      <Menu.Separator />
                                      {betaSettings(language.t("sidebar.settings"))}
                                      <Menu.Item
                                        onSelect={() => platform.openExternal(import.meta.env.AWMATE_BUILD === "true" ? "https://awmate.nxtgensec.org" : "https://opencode.ai/desktop-feedback")}
                                      >
                                        <Icon name="help" size="small" />
                                        {language.t("sidebar.help")}
                                      </Menu.Item>
                                    </Menu.Group>
                                  </Menu.Content>
                                </Menu.Portal>
                              </Menu>
                            </div>
                          </Portal>
                        )}
                      </Show>
                    )}
                  </Show>
                </Show>
                <Show when={!mobile()}>
                  <div class="flex-1" />
                </Show>
                <Show when={!props.verticalTabs}>
                  <div class="relative z-20 flex shrink-0 items-center justify-end gap-0 overflow-visible">
                    <TitlebarItems items={titlebarItems} />
                  </div>
                </Show>
              </div>
            )
          }}
        </Match>
      </Switch>
    </header>
  )
}
