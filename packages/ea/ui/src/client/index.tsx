/**
 * @ea/ui client plugin: the enterprise product shell.
 *
 * Contributions, all through public seams:
 * - the left column's browsing region (`sidebar.workspaces`) for the Bot and
 *   project shapes,
 * - the global panels (机器人 / 项目 / 审批 / 自动化 / 管理后台),
 * - the right Sidebar's Bot profile tab,
 * - the `ea-handoff` Chat node that renders Bot handoffs inside the native flow.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-client-ui-chat/client';
// Declares `ctx.slots` on the client Context (the renderer owns the service).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client';
import type {} from '@deepseek-ai/dsh-client-ui-layout/client';
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client';
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client';
import type {} from '@deepseek-ai/dsh-client-ui-session/client';
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client';
import { eaHandoffDefinition } from './handoff/definition.ts';
import { HandoffCard } from './handoff/HandoffCard.tsx';
import { handoffStyles } from './handoff/styles.ts';
import { EaSidebar } from './sidebar/EaSidebar.tsx';
import { sidebarStyles } from './sidebar/styles.ts';
import { botPanelStyles } from './bots/styles.ts';
import { installBotRightSeat, followMountedBot } from './bots/rightSeat.ts';
import { BotsPanel } from './pages/bots.tsx';
import { ProjectsPanel } from './pages/projects.tsx';
import { ApprovalsPanel } from './pages/approvals.tsx';
import { AutomationsPanel } from './pages/automations.tsx';
import { AdminPanel } from './pages/admin.tsx';
import { DshProvider } from './data.tsx';
import { ToastProvider } from './toast.tsx';
import { ErrorBoundary } from './components.tsx';
import { botsApi } from './api.ts';
import { openSession } from './dsh-client.ts';

/** Services the plugin body needs. */
export const inject = ['slots', 'layout', 'uiWorkspace', 'sidebarRight', 'sidebarRightTabs', 'uiConversation'];

/** Global panels contributed to the sidebar list and the main column. */
const PANELS = [
  { id: 'ea-bots', label: '机器人', order: 10, component: BotsPanel },
  { id: 'ea-projects', label: '项目', order: 20, component: ProjectsPanel },
  { id: 'ea-approvals', label: '待我审批', order: 30, component: ApprovalsPanel },
  { id: 'ea-automations', label: '自动化', order: 40, component: AutomationsPanel },
  { id: 'ea-admin', label: '管理后台', order: 90, component: AdminPanel },
] as const;

/** Which Bot owns the on-screen Session, from the Host's session links. */
function createBotResolver(): (sessionId: string) => string | undefined {
  let links: Array<{ sessionId: string; botId: string; kind: string }> = [];
  let loadedAt = 0;
  const load = async (): Promise<void> => {
    try {
      const rows = await botsApi.sessionLinks();
      links = rows;
      loadedAt = Date.now();
    } catch {
      // A failed refresh keeps the previous mapping; the seat simply does not move.
    }
  };
  void load();
  return (sessionId) => {
    if (Date.now() - loadedAt > 15_000) void load();
    return links.find((link) => link.sessionId === sessionId && link.kind === 'personal')?.botId;
  };
}

/** Install one style block once per client tree. */
function installStyles(ctx: ClientContext): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {};
    const tag = document.createElement('style');
    tag.dataset.eaStyles = '1';
    tag.textContent = `${sidebarStyles}\n${botPanelStyles}\n${handoffStyles}`;
    document.head.appendChild(tag);
    return () => tag.remove();
  }, 'ea-ui: styles');
}

/**
 * Register the product's global panels into the main column.
 *
 * The EA sidebar owns navigation through its quick entries and lists, so no
 * `sidebar.panellist` rows are contributed: the built-in launchers keep the
 * plugin and schedule entries reachable, and a second set of rows would
 * duplicate the sidebar's own navigation.
 */
function installPanels(ctx: ClientContext): void {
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
    )), `ea-ui: main-${panel.id}`);
  }
}

/** Client plugin body. */
export function apply(ctx: ClientContext): void {
  installStyles(ctx);
  installPanels(ctx);

  // Bot handoff cards inside the native Chat flow.
  ctx.effect(() => {
    const dispose = ctx.uiConversation.events.register(eaHandoffDefinition);
    return () => dispose();
  }, 'ea-ui: handoff definition');

  ctx.effect(() => ctx.slots.inject('conversation.chat.node', () => ctx.slots.register(
    { name: 'conversation.chat.node', key: 'ea-handoff' },
    ((props: never) => HandoffCard({
      ...(props as unknown as Parameters<typeof HandoffCard>[0]),
      openSession: (sessionId: string) => { ctx.uiWorkspace.openSession(sessionId as never); },
      openArtifact: (path: string) => { void ctx.sidebarRight.openResource(`dsh-resource://file/${path.replace(/^\//, '')}`); },
    })) as never,
  )), 'ea-ui: handoff renderer');

  // Right Sidebar Bot profile seat.
  const resolveBotId = createBotResolver();
  ctx.effect(() => installBotRightSeat(ctx as never, resolveBotId), 'ea-ui: bot right seat');
  ctx.effect(() => followMountedBot(ctx as never, resolveBotId), 'ea-ui: bot right follow');

  // Left column browsing region: Bot list or project tree.
  ctx.effect(() => ctx.slots.inject('sidebar.workspaces', () => ctx.slots.register(
    { name: 'sidebar.workspaces', priority: -100 },
    (props: { wide: boolean; expandSidebar: () => void }) => (
      <EaSidebar
        wide={props.wide}
        expandSidebar={props.expandSidebar}
        openSession={(sessionId) => { ctx.uiWorkspace.openSession(sessionId as never); }}
        openPanel={(panelId) => { ctx.layout.selectPanel(panelId as never); }}
        activePanelId={null}
        currentSessionId={undefined}
        currentBotId={undefined}
        inboxCount={0}
        projectMode={false}
        onExitProject={() => { ctx.layout.selectPanel('ea-projects' as never); }}
        onOpenProject={(projectId) => { ctx.layout.selectPanel('ea-project' as never); void projectId; }}
        openBot={(botId) => {
          void botsApi.openPersonalSession(botId).then((value) => {
            openSession(ctx as never, value.sessionId);
            ctx.layout.selectPanel(null);
          }).catch(() => {});
        }}
      />
    ),
  )), 'ea-ui: sidebar');
}

export default { inject, apply };
