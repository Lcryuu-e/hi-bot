/**
 * @ea/ui client plugin: the enterprise product shell.
 *
 * Contributions, all through public seams:
 * - the left column's browsing region (`sidebar.workspaces`): the Bot hub in
 *   the product's home mode, the native Workspace/Session browser in the
 *   project mode (this plugin disposes its own occupant there),
 * - the primary action row (`sidebar.header`): inbox, project entry, and the
 *   project surface's back + New Project controls,
 * - the project page and the approvals page in the main column,
 * - the right Sidebar's Bot profile tab,
 * - the `ea-handoff` Chat node inside the native flow,
 * - the Session-header status, Bot stack, composer hint and header menu rows.
 */
import React, { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Bot, WorkspaceDefaults } from '@ea/shared'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
// Declares `ctx.commandUi` on the client Context (the command UI plugin owns the service).
import type {} from '@deepseek-ai/dsh-client-ui-commands/client'
// Declares `ctx.contextMenus` on the client Context (the context-menu plugin owns the service).
import type {} from '@deepseek-ai/dsh-client-ui-context-menu/client'
// Declares `ctx.slots` on the client Context (the renderer owns the service).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
// Declares the `settings.section` slot used by the enterprise settings page.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { eaHandoffDefinition } from './handoff/definition.ts'
import { HandoffCard } from './handoff/HandoffCard.tsx'
import { handoffStyles } from './handoff/styles.ts'
import { EaSidebar } from './sidebar/EaSidebar.tsx'
import { SidebarHeader, type EaSidebarHeaderOwnerProps } from './sidebar/SidebarHeader.tsx'
import { NavRail, type EaNavRailOwnerProps } from './nav/NavRail.tsx'
import { HibotLogo } from './brand/HibotLogo.tsx'
import { sidebarStyles } from './sidebar/styles.ts'
import { botPanelStyles } from './bots/styles.ts'
import { projectStyles } from './project/styles.ts'
import { styles as baseStyles } from './styles.ts'
import { BOT_TAB_KIND, installBotRightSeat } from './bots/rightSeat.ts'
import { BotChromeButton } from './bots/BotChromeButton.tsx'
import { ProjectHeaderConfig } from './project/ProjectHeaderConfig.tsx'
import {
  ProjectComposerHint,
  ProjectSessionAvatars,
  ProjectSessionStatus,
  ProjectStageAccept,
} from './project/ProjectSessionHeader.tsx'
import { ApprovalsPanel } from './pages/approvals.tsx'
import { AttentionInboxPanel } from './pages/attention-inbox.tsx'
import { TaskView } from './pages/task-view.tsx'
import { ProjectPlanView } from './pages/project-plan-view.tsx'
import { SessionTabs, sessionTabs } from './session-tabs.tsx'
import { ChildArtifactStrip } from './child-artifacts.tsx'
import { ActiveTaskBar } from './active-tasks.tsx'
import { BoardPanel } from './pages/board.tsx'
import { OntologySettings } from './settings/OntologySettings.tsx'
import { DataPanel } from './settings/DataPanel.tsx'
import { ImSettings } from './settings/ImSettings.tsx'
import { GeneralDefaults } from './settings/GeneralDefaults.tsx'
import { DshProvider, invalidate, useApiData } from './data.tsx'
import { ToastProvider } from './toast.tsx'
import { ErrorBoundary } from './components.tsx'
import { approvalsApi, artifactUrl, attentionApi, botsApi, projectsApi, settingsApi } from './api.ts'
import { BotCreateDialog } from './bots/BotCreateDialog.tsx'
import { BotImportDialog } from './bots/BotImportDialog.tsx'
import { openSession } from './dsh-client.ts'
import { createShellStore, type ShellStore } from './state.ts'
import { createLinkIndex, type LinkIndex } from './session/links.ts'
import { registerSessionMenus } from './session/sessionMenu.ts'
import { installNavigation, type EaNavigation } from './navigation.ts'
import { DocCoeditAction } from './documents/DocCoeditAction.tsx'

/** Services the plugin body needs. */
export const inject = [
  'slots', 'layout', 'uiWorkspace', 'sidebarRight', 'sidebarRightTabs', 'uiConversation', 'sessions', 'contextMenus',
]

/** Global panel id of the approvals page behind the header inbox. */
const APPROVALS_PANEL = 'ea-approvals'
const ATTENTION_PANEL = 'ea-attention'

/** Global panel id of the board surface behind the rail's third entry. */
const BOARD_PANEL = 'ea-board'

/** Install the Hi Bot brand mark in the blank-session hero. */
function installHeroBrand(ctx: ClientContext): void {
  ctx.effect(() => ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register(
    { name: 'conversation.hero.brand.mark' },
    ((props: { size?: number; className?: string }) => (
      <HibotLogo size={props.size ?? 34} className={props.className} />
    )) as never,
  )), 'ea-ui: hero-brand')
}

/** Install one style block once per client tree. */
function installStyles(ctx: ClientContext): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const tag = document.createElement('style')
    tag.dataset.eaStyles = '1'
    tag.textContent = [baseStyles, sidebarStyles, botPanelStyles, projectStyles, handoffStyles].join('\n')
    document.head.appendChild(tag)
    return () => tag.remove()
  }, 'ea-ui: styles')
}

/** Shell navigation handed to every panel and the project page. */
function navigationFor(ctx: ClientContext, shell: ShellStore): EaNavigation {
  return {

    openProjectConversation: (projectId) => {
      shell.enterProjects(projectId)
      void projectsApi.sessions(projectId).then((rows) => {
        const lead = rows.find(row => row.kind === 'lead')
        // A project without a lead Session has no conversation to open; the
        // deleted detail page is not a fallback we keep alive.
        if (lead === undefined) return
        shell.setSession(lead.sessionId)
        openSession(ctx, lead.sessionId)
      }).catch(() => { /* the project row stays selectable; nothing to open */ })
    },
    closeProject: () => {
      shell.enterHome()
      ctx.layout.selectPanel(null)
    },
    openSession: (sessionId) => {
      shell.setSession(sessionId)
      openSession(ctx, sessionId)
    },
    projectId: shell.getSnapshot().projectId,
  }
}

/** Register the main-column pages this product owns. */
function installPanels(ctx: ClientContext, shell: ShellStore): void {
  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register(
    { name: 'main', key: APPROVALS_PANEL as never },
    () => (
      <DshProvider ctx={ctx as never}>
        <ErrorBoundary label="待我审批">
          <ToastProvider><ApprovalsPanel /></ToastProvider>
        </ErrorBoundary>
      </DshProvider>
    ),
  )), 'ea-ui: main-approvals')
  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register(
    { name: 'main', key: ATTENTION_PANEL as never },
    () => (
      <DshProvider ctx={ctx as never}>
        <ErrorBoundary label="待你决定">
          <ToastProvider><AttentionInboxPanel /></ToastProvider>
        </ErrorBoundary>
      </DshProvider>
    ),
  )), 'ea-ui: main-attention')
  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register(
    { name: 'main', key: BOARD_PANEL as never },
    () => (
      <DshProvider ctx={ctx as never}>
        <ErrorBoundary label="看板">
          <BoardPanel onExit={() => {
            shell.enterHome()
            ctx.layout.selectPanel(null)
          }} />
        </ErrorBoundary>
      </DshProvider>
    ),
  )), 'ea-ui: main-board')
}

interface WorkspacesLike {
  list: { getSnapshot: () => { items: Array<{ workspaceId: string; path: string }> } }
}

/** Open a project's lead conversation when its native workspace row is clicked. */
function installProjectRows(ctx: ClientContext, shell: ShellStore): void {
  ctx.effect(() => {
    const bound = new WeakSet<HTMLElement>()
    const bind = (): void => {
      for (const row of document.querySelectorAll<HTMLElement>('[class*="projectRow"]')) {
        if (bound.has(row)) continue
        bound.add(row)
        // Map the workspace row to its project by workspace identity/path, not
        // by session title: a lead Session may be renamed independently.
        const resolveProjectId = async (): Promise<string | undefined> => {
          const title = row.querySelector<HTMLElement>('[class*="title"]')?.textContent?.trim() ?? ''
          if (title === '' || title === '工作区' || title === '未分组') return undefined
          const projects = await projectsApi.list()
          const key = row.dataset.rowKey?.replace(/^workspace:/, '')
          const workspaces = ctx.get?.('workspaces') as WorkspacesLike | undefined
          const workspace = workspaces?.list.getSnapshot().items.find(item => item.workspaceId === key)
          return projects.find(project => workspace !== undefined && project.workspacePath === workspace.path)?.id
            ?? projects.find(project => project.name === title)?.id
        }
        const openConversation = (): void => {
          void resolveProjectId().then((projectId) => {
            if (projectId === undefined) return
            navigationFor(ctx, shell).openProjectConversation(projectId)
          }).catch(() => { /* the row stays a native tree row when the lookup fails */ })
        }
        row.addEventListener('click', (event) => {
          if (event.button !== 0) return
          const target = event.target as HTMLElement | null
          if (target === null || target.closest('button') !== null) return
          // An expanded row's native click would fold the group and hide the
          // Session we are about to open; the navigation itself reveals it.
          if (row.getAttribute('aria-expanded') === 'true') {
            event.preventDefault()
            event.stopPropagation()
          }
          openConversation()
        })
        row.addEventListener('keydown', (event) => {
          if (event.target !== row || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          row.click()
        })
      }
    }
    bind()
    const observer = new MutationObserver(bind)
    observer.observe(document.body, { childList: true, subtree: true })
    const timer = window.setInterval(bind, 1_000)
    return () => { observer.disconnect(); window.clearInterval(timer) }
  }, 'ea-ui: project row opens conversation')
}

/** Open one Bot's personal conversation and record it as the current Session. */
function makeBotOpener(ctx: ClientContext, shell: ShellStore): (botId: string) => void {
  return (botId) => {
    void botsApi.openPersonalSession(botId).then((value) => {
      shell.setSession(value.sessionId)
      shell.setProject(undefined)
      openSession(ctx, value.sessionId)
      ctx.layout.selectPanel(null)
    }).catch(() => {
      // A Host without the personal-session endpoint leaves the column untouched.
    })
  }
}

/**
 * Open the lead Bot when the product starts on an empty conversation view.
 *
 * Home is the main Bot's conversation, so landing there with nothing on screen
 * opens it. The Session-header probe publishes any Session that is already on
 * screen before this timer fires, so a restored conversation is never replaced.
 */
function installHomeEntry(ctx: ClientContext, shell: ShellStore): void {
  ctx.effect(() => {
    const timer = window.setTimeout(() => {
      const state = shell.getSnapshot()
      if (state.mode !== 'home' || state.sessionId !== undefined) return
      void botsApi.list().then((bots) => {
        const lead = bots.find(bot => bot.kind === 'lead')
        if (lead === undefined || shell.getSnapshot().sessionId !== undefined) return
        void botsApi.openPersonalSession(lead.id).then((value) => {
          shell.setSession(value.sessionId)
          openSession(ctx, value.sessionId)
        }).catch(() => {})
      }).catch(() => {})
    }, 1200)
    return () => { window.clearTimeout(timer) }
  }, 'ea-ui: home entry')
}

/** The Bot hub occupant: the shortcut tiles and the Bot list. */
function HomeSidebar({ wide, expandSidebar, shell, links, openBot }: {
  wide: boolean
  expandSidebar: () => void
  shell: ShellStore
  links: LinkIndex
  openBot: (botId: string) => void
}): ReactNode {
  const state = useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot)
  const rows = useSyncExternalStore(links.subscribe, links.getSnapshot, links.getSnapshot)
  const activeBotId = state.sessionId === undefined
    ? undefined
    : rows.find(row => row.sessionId === state.sessionId)?.botId
  return (
    <EaSidebar
      wide={wide}
      expandSidebar={expandSidebar}
      activeBotId={activeBotId}
      openBot={openBot}
    />
  )
}

/**
 * Keep the Bot hub registration live only in home mode.
 *
 * The native Workspace/Session browser owns the region in project mode, so this
 * plugin removes its own occupant there and lets the shell's default show.
 */
function installSidebar(ctx: ClientContext, shell: ShellStore, links: LinkIndex): void {
  const openBot = makeBotOpener(ctx, shell)
  ctx.effect(() => {
    let dispose: (() => void) | undefined
    const sync = (): void => {
      const mode = shell.getSnapshot().mode
      if (mode !== 'home') {
        dispose?.()
        dispose = undefined
        return
      }
      if (dispose !== undefined) return
      dispose = ctx.slots.inject('sidebar.workspaces', () => ctx.slots.register(
        { name: 'sidebar.workspaces', priority: -100 },
        (props: { wide: boolean; expandSidebar: () => void }) => (
          <HomeSidebar wide={props.wide} expandSidebar={props.expandSidebar} shell={shell} links={links} openBot={openBot} />
        ),
      ))
    }
    const stop = shell.subscribe(sync)
    sync()
    return () => {
      stop()
      dispose?.()
      dispose = undefined
    }
  }, 'ea-ui: sidebar')
}

/** The primary action row, bound to the shell selection. */
function HeaderSeat(props: EaSidebarHeaderOwnerProps & {
  shell: ShellStore
  openBot: (botId: string) => void
  onOpenApprovals: () => void
  onOpenAttention: () => void
  onProjectCreated: (project: { id: string }) => void
  onProjectFallback: (projectId: string) => void
}): ReactNode {
  const state = useSyncExternalStore(props.shell.subscribe, props.shell.getSnapshot, props.shell.getSnapshot)
  const [createOpen, setCreateOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const approvals = useApiData('ea:approvals:pending', () => approvalsApi.list({ status: 'pending' }), {
    cacheMs: 5_000,
    pollMs: 20_000,
  })
  const attention = useApiData('ea:attention:open', () => attentionApi.list({ status: 'open' }), {
    cacheMs: 4_000,
    pollMs: 20_000,
  })
  const bots = useApiData<Bot[]>('ea:bots', botsApi.list, { cacheMs: 8_000, pollMs: 20_000 })
  const defaults = useApiData<WorkspaceDefaults>('ea:settings:defaults', settingsApi.defaults, { cacheMs: 30_000 })
  const sessionLinks = useApiData('ea:header-session-links', botsApi.sessionLinks, { cacheMs: 3_000, pollMs: 10_000 })
  useEffect(() => {
    document.body.dataset.eaMode = state.mode
    return () => { delete document.body.dataset.eaMode }
  }, [state.mode])
  useEffect(() => {
    if (state.mode !== 'projects' || state.sessionId === undefined) return
    const activeProject = sessionLinks.data?.find(link => link.sessionId === state.sessionId)?.projectId
    if (activeProject !== undefined && activeProject !== null) return
    const target = state.projectId ?? window.localStorage.getItem('ea:last-project')
    if (target !== null && target !== '') props.onProjectFallback(target)
  }, [state.mode, state.projectId, state.sessionId, sessionLinks.data, props.onProjectFallback])
  return (
    <>
      <SidebarHeader
        wide={props.wide}
        collapsed={props.collapsed}
        canStartSession={props.canStartSession}
        mode={state.mode}
        inboxCount={approvals.data?.length ?? 0}
        attentionCount={attention.data?.length ?? 0}
        onOpenAttention={props.onOpenAttention}
        onOpenApprovals={props.onOpenApprovals}
        onCreateBot={() => { setCreateOpen(true) }}
        onProjectCreated={(project) => { props.onProjectCreated(project) }}
      />
      <ProjectHeaderConfig projectId={state.projectId} enabled={state.mode === 'projects'} />
      <BotCreateDialog
        open={createOpen}
        bots={bots.data ?? []}
        defaults={defaults.data}
        onClose={() => { setCreateOpen(false) }}
        onCreated={(bot) => {
          setCreateOpen(false)
          invalidate('ea:bots')
          props.openBot(bot.id)
        }}
        onImport={() => { setCreateOpen(false); setImportOpen(true) }}
      />
      <BotImportDialog
        open={importOpen}
        onClose={() => { setImportOpen(false) }}
        onImported={(bot) => {
          setImportOpen(false)
          invalidate('ea:bots')
          props.openBot(bot.id)
        }}
      />
    </>
  )
}

/** Register the primary action row occupant. */
function installHeader(ctx: ClientContext, shell: ShellStore): void {
  ctx.effect(() => ctx.slots.inject('sidebar.header', () => ctx.slots.register(
    { name: 'sidebar.header' },
    (props: EaSidebarHeaderOwnerProps) => (
      <HeaderSeat
        {...props}
        shell={shell}
        openBot={makeBotOpener(ctx, shell)}
        onOpenApprovals={() => { ctx.layout.selectPanel(APPROVALS_PANEL as never) }}
        onOpenAttention={() => { ctx.layout.selectPanel(ATTENTION_PANEL as never) }}
        onProjectCreated={(project) => {
          invalidate('ea:projects')
          navigationFor(ctx, shell).openProjectConversation(project.id)
        }}
        onProjectFallback={(projectId) => {
          navigationFor(ctx, shell).openProjectConversation(projectId)
        }}
      />
    ),
  )), 'ea-ui: sidebar header')
}

/** The navigation rail, bound to the shell selection. */
function NavSeat(props: EaNavRailOwnerProps & {
  shell: ShellStore
  onHome: () => void
  onProjects: () => void
  onBoard: () => void
}): ReactNode {
  const state = useSyncExternalStore(props.shell.subscribe, props.shell.getSnapshot, props.shell.getSnapshot)

  return (
    <NavRail
      wide={props.wide}
      collapsed={props.collapsed}
      toggleSidebar={props.toggleSidebar}
      mode={state.mode}
      onHome={props.onHome}
      onProjects={props.onProjects}
      onBoard={props.onBoard}
    />
  )
}

/** Register the navigation rail occupant. */
function installNav(ctx: ClientContext, shell: ShellStore): void {
  ctx.effect(() => ctx.slots.inject('sidebar.nav', () => ctx.slots.register(
    { name: 'sidebar.nav' },
    (props: EaNavRailOwnerProps) => (
      <NavSeat
        {...props}
        shell={shell}
        onHome={() => {
          shell.enterHome()
          ctx.layout.selectPanel(null)
        }}
        onProjects={() => { shell.enterProjects(shell.getSnapshot().projectId) }}
        onBoard={() => {
          shell.enterBoard()
          ctx.layout.selectPanel(BOARD_PANEL as never)
        }}
      />
    ),
  )), 'ea-ui: navigation rail')
}

/**
 * Show or hide the Bot detail tab in the right panel.
 *
 * Clicking the chrome avatar shows the Bot, clicking it again collapses the
 * panel; any other tab keeps the panel, exactly as the native tabs behave.
 */
function makeBotDetailToggle(ctx: ClientContext, links: LinkIndex): (botId: string, sessionId: string) => void {
  return (botId, sessionId) => {
    const rightbar = ctx.sidebarRight
    const showing = rightbar.isExpanded()
      && rightbar.active()?.kind === BOT_TAB_KIND
      && rightbar.mounted.getSnapshot() === sessionId
    if (showing) {
      rightbar.toggleExpanded()
      return
    }
    rightbar.openTab(BOT_TAB_KIND, { params: { botId } })
    if (!rightbar.isExpanded()) rightbar.toggleExpanded()
    links.refresh()
  }
}

/**
 * The Bot entry in the conversation header's corner seat, beside the native
 * right-panel toggle. Living in the header flow lets it ride the same
 * left-to-right restore motion as the native control.
 */
function HeaderBotEntry({ shell, links, onToggle }: {
  shell: ShellStore
  links: LinkIndex
  onToggle: (botId: string, sessionId: string) => void
}): ReactNode {
  const state = useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot)
  const rows = useSyncExternalStore(links.subscribe, links.getSnapshot, links.getSnapshot)
  const sessionId = state.sessionId
  const row = sessionId === undefined ? undefined : rows.find(candidate => candidate.sessionId === sessionId)
  const [target, setTarget] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (sessionId === undefined || state.mode !== 'home' || row?.kind !== 'personal') {
      setTarget(null)
      return
    }
    const corner = document.querySelector('[data-conversation-header-corner]')
    if (!(corner instanceof HTMLElement)) {
      setTarget(null)
      return
    }
    const host = document.createElement('span')
    host.className = 'ea-header-bot-slot'
    corner.appendChild(host)
    setTarget(host)
    return () => {
      host.remove()
      setTarget(null)
    }
  }, [sessionId, state.mode, row?.kind])
  if (sessionId === undefined || row?.kind !== 'personal' || target === null) return null
  return createPortal(<BotChromeButton sessionId={sessionId} onToggle={onToggle} />, target)
}

function installBotHeaderEntry(ctx: ClientContext, shell: ShellStore, links: LinkIndex): void {
  const toggle = makeBotDetailToggle(ctx, links)
  ctx.effect(() => ctx.slots.inject('conversation.header.leading', () => ctx.slots.register(
    { name: 'conversation.header.leading' },
    () => <HeaderBotEntry shell={shell} links={links} onToggle={toggle} />,
  )), 'ea-ui: bot header entry')

}

/**
 * Record the on-screen Session in the shell store.
 *
 * Sessions also open from the native browser and from panels, so the store
 * learns the current one from the header it is rendered into rather than from
 * this plugin's own navigation calls alone.
 */
function SessionSync({ sessionId, shell, links }: {
  sessionId: string
  shell: ShellStore
  links: LinkIndex
}): null {
  const rows = useSyncExternalStore(links.subscribe, links.getSnapshot, links.getSnapshot)
  useEffect(() => {
    // A Session opened for a Bot that was not in the index yet must resolve its
    // header entry without waiting for the 20s poll.
    links.refresh()
  }, [sessionId, links])
  useEffect(() => {
    const projectId = rows.find(row => row.sessionId === sessionId)?.projectId ?? undefined
    shell.setSession(sessionId)
    shell.setProject(projectId)
    // Opening a project conversation from the board leaves the board behind, so
    // the rail keeps naming the surface the pane is actually showing.
    if (projectId !== undefined && shell.getSnapshot().mode === 'board') shell.enterProjects(projectId)
  }, [sessionId, rows, shell])
  return null
}

/** The enterprise settings page inside the native Settings dialog. */
function installSettings(ctx: ClientContext): void {
  ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register(
    { name: 'settings.section', id: 'ontology', order: 20, label: () => '本体' },
    OntologySettings as never,
  )), 'ea-ui: ontology settings')
  ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register(
    { name: 'settings.section', id: 'data', order: 30, label: () => '数据与备份' },
    (() => <div className="ea-settings-page"><DataPanel /></div>) as never,
  )), 'ea-ui: data settings')
  ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register(
    { name: 'settings.section', id: 'external-im', order: 40, label: () => '外部 IM' },
    (() => <ImSettings ctx={ctx} />) as never,
  )), 'ea-ui: external IM settings')

  // dsh-im registers its own settings section. EA owns the External IM page, so
  // hide the duplicate as soon as the client service becomes available.
  ctx.effect(() => {
    let timer: ReturnType<typeof setInterval> | undefined
    const hide = (): void => {
      const client = ctx.get?.('dshImClient') as { setSettingsVisible?: (visible: boolean) => void } | undefined
      if (client?.setSettingsVisible === undefined) return
      client.setSettingsVisible(false)
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
    }
    hide()
    if (timer === undefined) timer = setInterval(hide, 250)
    return () => { if (timer !== undefined) clearInterval(timer) }
  }, 'ea-ui: hide duplicate IM settings')
  // Publish the shell's resolved color scheme for product surfaces that are
  // not yet expressed with --dsw-* tokens (the board's dark editorial palette).
  ctx.effect(() => {
    const apply = (): void => {
      const scheme = getComputedStyle(document.documentElement).colorScheme || ''
      document.body.dataset.eaTheme = scheme.includes('light') ? 'light' : 'dark'
    }
    apply()
    const observer = new MutationObserver(apply)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-ds-theme-source'] })
    const timer = window.setInterval(apply, 1_000)
    return () => { observer.disconnect(); window.clearInterval(timer) }
  }, 'ea-ui: resolved color scheme')
  // The native workspace tree also contains each Bot's personal space. EA's
  // product tree is project-only: keep personal sessions reachable from their
  // Bot, but do not render those groups in the project workspace list.
  ctx.effect(() => {
    const hidePersonal = (): void => {
      for (const row of document.querySelectorAll<HTMLElement>('[class*="projectRow"]')) {
        const title = row.querySelector<HTMLElement>('[class*="title"]')?.textContent?.trim() ?? ''
        if (!title.endsWith('的个人空间')) continue
        const section = row.closest<HTMLElement>('[class*="groupSection"]')
        if (section !== null) {
          section.dataset.eaPersonalWorkspace = 'hidden'
          continue
        }
      }
    }
    hidePersonal()
    const observer = new MutationObserver(hidePersonal)
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    const timer = window.setInterval(hidePersonal, 1_000)
    return () => { observer.disconnect(); window.clearInterval(timer) }
  }, 'ea-ui: project-only workspace tree')
  ctx.effect(() => ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'ea-tasks',
    order: 5,
    label: () => '任务视图',
  }, ((props: { sessionId?: string }) => (
    <TaskView
      mainSessionId={props.sessionId ?? ''}
      onOpenChild={(childSessionId, label, mainSessionId) => {
        if (mainSessionId !== '') sessionTabs.openChild({ mainSessionId, sessionId: childSessionId, label })
        openSession(ctx, childSessionId)
      }}
    />
  )) as never)), 'ea-ui: task view')

  ctx.effect(() => ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'ea-project-plan',
    order: 7,
    label: () => '执行计划',
  }, ((props: { sessionId?: string }) => <ProjectPlanView sessionId={props.sessionId ?? ''} />) as never)), 'ea-ui: project plan view')
  // The plan tab belongs to project Sessions only; the slot registry is global, so
  // hide its header button when the shell is not in project mode.
  ctx.effect(() => {
    const hide = (): void => {
      const project = document.body.dataset.eaProjectSession === '1'
      for (const button of document.querySelectorAll<HTMLElement>('button, [role="tab"]')) {
        if (button.textContent?.trim() === '执行计划') {
          if (project) button.style.removeProperty('display')
          else button.style.display = 'none'
        }
      }
    }
    hide()
    const observer = new MutationObserver(hide)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-ea-mode'] })
    return () => observer.disconnect()
  }, 'ea-ui: project-only plan tab')

  ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(
    { name: 'conversation.session.header.actions', id: 'ea-session-tabs', order: 60 },
    ((props: { sessionId: string }) => <SessionTabs sessionId={props.sessionId} onOpen={sessionId => { openSession(ctx, sessionId) }} />) as never,
  )), 'ea-ui: session tabs')

  ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(
    { name: 'conversation.session.header.actions', id: 'ea-child-artifacts', order: 55 },
    ((props: { sessionId: string }) => <ChildArtifactStrip sessionId={props.sessionId} />) as never,
  )), 'ea-ui: child artifacts')

  ctx.effect(() => ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
    { name: 'conversation.input.dock', id: 'ea-active-tasks', order: 30 },
    ((props: { sessionId: string }) => <ActiveTaskBar sessionId={props.sessionId} />) as never,
  )), 'ea-ui: active task bar')

  ctx.effect(() => ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'ea-todo',
    order: 6,
    label: () => '待办',
  }, ((props: { sessionId?: string }) => (
    <DshProvider ctx={ctx as never}>
      <AttentionInboxPanel sessionId={props.sessionId} />
    </DshProvider>
  )) as never)), 'ea-ui: todo view')

  ctx.effect(() => ctx.slots.inject('settings.general.item', () => ctx.slots.register(
    { name: 'settings.general.item', id: 'ea-defaults', order: 60 },
    GeneralDefaults as never,
  )), 'ea-ui: workspace defaults row')
}

/** Client plugin body. */
/**
 * In a plain browser on macOS, mirror the desktop platform attribute so the
 * product can be reviewed with the same rail and window insets as the packaged
 * app. The native shell already marks itself (and exposes dshDesktop), so this
 * never runs inside Electron and never draws fake window controls there.
 */
function installBrowserPreview(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const root = document.documentElement
  if (root.dataset.platform !== undefined) return
  if ((window as Window & { dshDesktop?: unknown }).dshDesktop !== undefined) return
  if (!/Macintosh|Mac OS X/.test(navigator.userAgent)) return
  root.dataset.platform = 'darwin'
  root.dataset.eaBrowserPreview = 'true'
}

export function apply(ctx: ClientContext): void {
  installBrowserPreview()
  const shell = createShellStore()
  const links = createLinkIndex()
  const navigation = navigationFor(ctx, shell)
  ctx.effect(() => installNavigation(navigation), 'ea-ui: navigation')
  installStyles(ctx)
  installHeroBrand(ctx)
  // Hi Bot's plan flow is EA's plan_submit; keep the upstream /plan command out of the menu.
  ctx.inject(['commandUi'], (scope) => {
    scope.commandUi.hide('plan')
  })
  installProjectRows(ctx, shell)
  installPanels(ctx, shell)
  installSidebar(ctx, shell, links)
  installHeader(ctx, shell)
  installNav(ctx, shell)
  installBotHeaderEntry(ctx, shell, links)
  installHomeEntry(ctx, shell)
  installSettings(ctx)
  ctx.effect(() => {
    links.refresh()
    const timer = window.setInterval(() => { links.refresh() }, 5_000)
    return () => {
      window.clearInterval(timer)
    }
  }, 'ea-ui: session links')
  registerSessionMenus(ctx, {
    links,
    openSession: navigation.openSession,
  })

  // A dead Host looks like an empty product unless the shell says so.
  ctx.effect(() => {
    let timer: number | undefined
    let banner: HTMLDivElement | undefined
    const check = async (): Promise<void> => {
      try {
        const response = await fetch('/enterprise/api/health', { cache: 'no-store' })
        if (!response.ok) throw new Error(String(response.status))
        banner?.remove()
        banner = undefined
      } catch {
        if (banner !== undefined) return
        banner = document.createElement('div')
        banner.className = 'ea-host-offline'
        banner.textContent = '后台已断开，请重启 Host 后刷新页面；当前数据可能不完整。'
        document.body.appendChild(banner)
      }
    }
    void check()
    timer = window.setInterval(() => { void check() }, 5_000)
    return () => {
      if (timer !== undefined) window.clearInterval(timer)
      banner?.remove()
    }
  }, 'ea-ui: host offline banner')

  // Bot handoff cards inside the native Chat flow.
  ctx.effect(() => {
    const dispose = ctx.uiConversation.events.register(eaHandoffDefinition)
    return () => dispose()
  }, 'ea-ui: handoff definition')

  ctx.effect(() => ctx.slots.inject('conversation.chat.node', () => ctx.slots.register(
    { name: 'conversation.chat.node', key: 'ea-handoff' },
    ((props: never) => HandoffCard({
      ...(props as unknown as Parameters<typeof HandoffCard>[0]),
      openSession: (sessionId: string) => { openSession(ctx, sessionId) },
      openArtifact: (path: string) => {
        const url = artifactUrl(path)
        void fetch(url).then((response) => {
          if (!response.ok) throw new Error(response.status === 404 ? '产物文件不存在' : '产物不可访问')
          window.open(url, '_blank', 'noopener,noreferrer')
        }).catch((error: unknown) => {
          window.alert(error instanceof Error ? error.message : String(error))
        })
      },
    })) as never,
  )), 'ea-ui: handoff renderer')

  // Project context in the native Session header: how many Bots work here and
  // who they are, matching the project page header.
  ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(
    { name: 'conversation.session.header.actions', id: 'ea-session-sync', order: 1 },
    ((props: { sessionId: string }) => (
      <SessionSync sessionId={props.sessionId} shell={shell} links={links} />
    )) as never,
  )), 'ea-ui: session sync')
  ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(
    { name: 'conversation.session.header.actions', id: 'ea-project-stage-accept', order: 101 },
    ProjectStageAccept as never,
  )), 'ea-ui: project stage accept')

  ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(
    { name: 'conversation.session.header.actions', id: 'ea-project-status', order: 100 },
    ProjectSessionStatus as never,
  )), 'ea-ui: project session status')
  ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register(
    { name: 'conversation.session.header.utilities', id: 'ea-project-bots', order: 100 },
    ProjectSessionAvatars as never,
  )), 'ea-ui: project session bots')
  ctx.effect(() => ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
    { name: 'conversation.input.dock', id: 'ea-project-hint', order: 100 },
    ProjectComposerHint as never,
  )), 'ea-ui: project composer hint')

  // Right Sidebar Bot profile seat.
  const resolveBotId = (sessionId: string): string | undefined => {
    const row = links.find(sessionId)
    return row?.kind === 'personal' ? row.botId : undefined
  }
  ctx.effect(() => installBotRightSeat(ctx as never, resolveBotId), 'ea-ui: bot right seat')

  // AI co-creation entry in the shared document preview header.
  ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document.actions', () => ctx.slots.register(
    { name: 'sidebar.right.tab.document.actions', id: 'ea-doc-coedit', order: 50 },
    DocCoeditAction as never,
  )), 'ea-ui: document coedit')
}

export default { inject, apply }
