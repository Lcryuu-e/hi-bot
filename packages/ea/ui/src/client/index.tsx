/**
 * @ea/ui client plugin: the enterprise product shell.
 *
 * Contributions, all through public seams:
 * - the left column's browsing region (`sidebar.workspaces`) with two shapes:
 *   Bot conversations at the first level, the open project's Sessions at the
 *   second,
 * - the global panels (机器人 / 项目 / 审批 / 自动化 / 管理后台) and the level-two
 *   project page,
 * - the right Sidebar's Bot profile tab,
 * - the `ea-handoff` Chat node that renders Bot handoffs inside the native flow.
 */
import React, { useSyncExternalStore } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
// Declares `ctx.slots` on the client Context (the renderer owns the service).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { eaHandoffDefinition } from './handoff/definition.ts'
import { HandoffCard } from './handoff/HandoffCard.tsx'
import { handoffStyles } from './handoff/styles.ts'
import { EaSidebar } from './sidebar/EaSidebar.tsx'
import { EaProjectSidebar } from './sidebar/EaProjectSidebar.tsx'
import { sidebarStyles } from './sidebar/styles.ts'
import { botPanelStyles } from './bots/styles.ts'
import { projectStyles } from './project/styles.ts'
import { styles as baseStyles } from './styles.ts'
import { installBotRightSeat, followMountedBot } from './bots/rightSeat.ts'
import { ProjectPage } from './project/ProjectPage.tsx'
import {
  ProjectComposerHint,
  ProjectPageLink,
  ProjectSessionAvatars,
  ProjectSessionStatus,
} from './project/ProjectSessionHeader.tsx'
import { TopicAction } from './session/TopicAction.tsx'
import { useSessionTitles } from './session/sessionTitles.ts'
import { BotsPanel } from './pages/bots.tsx'
import { ProjectsPanel } from './pages/projects.tsx'
import { ApprovalsPanel } from './pages/approvals.tsx'
import { AutomationsPanel } from './pages/automations.tsx'
import { AdminPanel } from './pages/admin.tsx'
import { DshProvider } from './data.tsx'
import { ToastProvider } from './toast.tsx'
import { ErrorBoundary } from './components.tsx'
import { botsApi, approvalsApi, projectsApi } from './api.ts'
import { openSession } from './dsh-client.ts'
import { createShellStore, type ShellStore } from './state.ts'
import { installNavigation, type EaNavigation } from './navigation.ts'

/** Services the plugin body needs. */
export const inject = ['slots', 'layout', 'uiWorkspace', 'sidebarRight', 'sidebarRightTabs', 'uiConversation', 'sessions']

/** Global panel id of the level-two project page. */
const PROJECT_PANEL = 'ea-project'

/** Panels whose whole page is contributed by this plugin. */
const PANELS = [
  { id: 'ea-bots', label: '机器人', component: BotsPanel },
  { id: 'ea-projects', label: '项目', component: ProjectsPanel },
  { id: 'ea-approvals', label: '待我审批', component: ApprovalsPanel },
  { id: 'ea-automations', label: '自动化', component: AutomationsPanel },
  { id: 'ea-admin', label: '管理后台', component: AdminPanel },
] as const

/** Which Bot owns the on-screen Session, from the Host's session links. */
function createBotResolver(): (sessionId: string) => string | undefined {
  let links: Array<{ sessionId: string; botId: string; kind: string }> = []
  let loadedAt = 0
  const load = async (): Promise<void> => {
    try {
      links = await botsApi.sessionLinks()
      loadedAt = Date.now()
    } catch {
      // A failed refresh keeps the previous mapping; the seat simply does not move.
    }
  }
  void load()
  return (sessionId) => {
    if (Date.now() - loadedAt > 15_000) void load()
    return links.find(link => link.sessionId === sessionId && link.kind === 'personal')?.botId
  }
}

/** Install one style block once per client tree. */
function installStyles(ctx: ClientContext): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const tag = document.createElement('style')
    tag.dataset.eaStyles = '1'
    tag.textContent = `${baseStyles}\n${sidebarStyles}\n${botPanelStyles}\n${projectStyles}\n${handoffStyles}`
    document.head.appendChild(tag)
    return () => tag.remove()
  }, 'ea-ui: styles')
}

/**
 * Register the product's global panels into the main column.
 *
 * The EA sidebar owns navigation through its own entries, so no
 * `sidebar.panellist` rows are contributed: the built-in launchers keep the
 * plugin and schedule entries reachable, and a second set of rows would
 * duplicate the sidebar's navigation.
 * @param ctx - client context.
 * @param shell - shared shell selection.
 */
/** Shell navigation handed to every panel and the level-two page. */
function navigationFor(ctx: ClientContext, shell: ShellStore): EaNavigation {
  // A late response for a superseded project must not steal the conversation.
  let projectOpenSequence = 0
  return {
    openProjectPage: (projectId) => {
      shell.enterProject(projectId)
      ctx.layout.selectPanel(PROJECT_PANEL as never)
    },
    openProjectConversation: (projectId) => {
      shell.enterProject(projectId)
      const sequence = ++projectOpenSequence
      void projectsApi.sessions(projectId).then((rows) => {
        if (sequence !== projectOpenSequence) return
        const lead = rows.find(row => row.kind === 'lead')
        if (lead === undefined) {
          ctx.layout.selectPanel(PROJECT_PANEL as never)
          return
        }
        shell.setSession(lead.sessionId)
        openSession(ctx, lead.sessionId)
      }).catch(() => {
        if (sequence === projectOpenSequence) ctx.layout.selectPanel(PROJECT_PANEL as never)
      })
    },
    closeProject: () => {
      shell.leaveProject()
      ctx.layout.selectPanel('ea-projects' as never)
    },
    openSession: (sessionId) => {
      shell.setSession(sessionId)
      openSession(ctx, sessionId)
    },
    projectId: shell.getSnapshot().projectId,
  }
}

function installPanels(ctx: ClientContext, shell: ShellStore): void {
  for (const panel of PANELS) {
    ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register(
      { name: 'main', key: panel.id as never },
      () => (
        <DshProvider ctx={ctx as never}>
          <ErrorBoundary label={panel.label}>
            <ToastProvider>
              {panel.component()}
            </ToastProvider>
          </ErrorBoundary>
        </DshProvider>
      ),
    )), `ea-ui: main-${panel.id}`)
  }

  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register(
    { name: 'main', key: PROJECT_PANEL as never },
    () => <ProjectMain ctx={ctx} shell={shell} />,
  )), 'ea-ui: main-project')
}

/** Level-two project page bound to the current shell selection. */
function ProjectMain({ ctx, shell }: { ctx: ClientContext; shell: ShellStore }): React.ReactNode {
  const state = useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot)
  if (state.projectId === undefined) {
    return (
      <DshProvider ctx={ctx as never}>
        <ToastProvider><ProjectsPanel /></ToastProvider>
      </DshProvider>
    )
  }
  return (
    <DshProvider ctx={ctx as never}>
      <ErrorBoundary label="项目">
        <ToastProvider>
          <ProjectPage
            projectId={state.projectId}
            onBack={() => { shell.leaveProject(); ctx.layout.selectPanel('ea-projects' as never) }}
            onOpenSession={(sessionId) => {
              shell.setSession(sessionId)
              openSession(ctx, sessionId)
            }}
            onClose={() => { shell.leaveProject(); ctx.layout.selectPanel('ea-projects' as never) }}
          />
        </ToastProvider>
      </ErrorBoundary>
    </DshProvider>
  )
}

/** Client plugin body. */
export function apply(ctx: ClientContext): void {
  const shell = createShellStore()
  const navigation = navigationFor(ctx, shell)
  ctx.effect(() => installNavigation(navigation), 'ea-ui: navigation')
  installStyles(ctx)
  installPanels(ctx, shell)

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
      openArtifact: (path: string) => { void ctx.sidebarRight.openResource(`dsh-resource://file/${path.replace(/^\//, '')}`) },
    })) as never,
  )), 'ea-ui: handoff renderer')

  // Project context in the native Session header: how many Bots work here and
  // who they are, matching the level-two project page header.
  ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(
    { name: 'conversation.session.header.actions', id: 'ea-project-status', order: 100 },
    ProjectSessionStatus as never,
  )), 'ea-ui: project session status')
  ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register(
    { name: 'conversation.session.header.utilities', id: 'ea-project-bots', order: 100 },
    ProjectSessionAvatars as never,
  )), 'ea-ui: project session bots')
  ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(
    { name: 'conversation.session.header.actions', id: 'ea-new-topic', order: 90 },
    TopicAction as never,
  )), 'ea-ui: new topic action')
  ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(
    { name: 'conversation.session.header.actions', id: 'ea-project-page-link', order: 95 },
    ProjectPageLink as never,
  )), 'ea-ui: project page link')
  ctx.effect(() => ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
    { name: 'conversation.input.dock', id: 'ea-project-hint', order: 100 },
    ProjectComposerHint as never,
  )), 'ea-ui: project composer hint')

  // Right Sidebar Bot profile seat.
  const resolveBotId = createBotResolver()
  ctx.effect(() => installBotRightSeat(ctx as never, resolveBotId), 'ea-ui: bot right seat')
  ctx.effect(() => followMountedBot(ctx as never, resolveBotId), 'ea-ui: bot right follow')

  // Left column browsing region: the Bot shape, or the project tree once a
  // project is open.
  ctx.effect(() => ctx.slots.inject('sidebar.workspaces', () => ctx.slots.register(
    { name: 'sidebar.workspaces', priority: -100 },
    (props: { wide: boolean; expandSidebar: () => void }) => (
      <SidebarRoot ctx={ctx} shell={shell} navigation={navigation} wide={props.wide} expandSidebar={props.expandSidebar} />
    ),
  )), 'ea-ui: sidebar')
}

/** Inbox badge count: pending approvals the user must decide. */
function useInboxCount(): number {
  const [count, setCount] = React.useState(0)
  React.useEffect(() => {
    let live = true
    const load = (): void => {
      void approvalsApi.list({ status: 'pending' }).then((rows) => {
        if (live) setCount(rows.length)
      }).catch(() => {})
    }
    load()
    const timer = setInterval(load, 20_000)
    return () => { live = false; clearInterval(timer) }
  }, [])
  return count
}

/** The left column occupant: picks the shape from the shell selection. */
function SidebarRoot({ ctx, shell, navigation, wide, expandSidebar }: {
  ctx: ClientContext
  shell: ShellStore
  navigation: EaNavigation
  wide: boolean
  expandSidebar: () => void
}): React.ReactNode {
  const state = useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot)
  const inboxCount = useInboxCount()
  const sessionTitles = useSessionTitles(ctx)

  if (state.projectId !== undefined) {
    return (
      <EaProjectSidebar
        wide={wide}
        expandSidebar={expandSidebar}
        projectId={state.projectId}
        sessionId={state.sessionId}
        sessionTitles={sessionTitles}
        onBack={() => { shell.leaveProject(); ctx.layout.selectPanel('ea-projects' as never) }}
        onOpenSession={(sessionId) => { shell.setSession(sessionId); openSession(ctx, sessionId) }}
        onNewSession={() => { ctx.layout.selectPanel(null) }}
        onOpenProjectPage={() => { if (state.projectId !== undefined) navigation.openProjectPage(state.projectId) }}
      />
    )
  }

  return (
    <EaSidebar
      wide={wide}
      expandSidebar={expandSidebar}
      openSession={(sessionId) => { openSession(ctx, sessionId) }}
      openPanel={(panelId) => { ctx.layout.selectPanel(panelId as never) }}
      activePanelId={null}
      currentSessionId={undefined}
      currentBotId={undefined}
      inboxCount={inboxCount}
      projectMode={false}
      onExitProject={() => { shell.leaveProject(); ctx.layout.selectPanel('ea-projects' as never) }}
      onOpenProject={(projectId) => { navigation.openProjectConversation(projectId) }}
      openBot={(botId) => {
        void botsApi.openPersonalSession(botId).then((value) => {
          openSession(ctx, value.sessionId)
          ctx.layout.selectPanel(null)
        }).catch(() => {})
      }}
    />
  )
}

export default { inject, apply }
