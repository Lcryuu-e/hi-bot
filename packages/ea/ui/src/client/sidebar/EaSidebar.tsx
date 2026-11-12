/**
 * EA sidebar: replaces the workspace/session browser in the left column with the
 * product's two shapes — Bot conversations, and a project tree.
 *
 * The shell still owns the column, its collapse and its scroll container; this
 * occupant only decides what the browsing region shows, so fold/rail behavior
 * stays native.
 * @module @deepseek-ai/dsh-ea-ui/client/sidebar
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Bot, Project } from '@ea/shared';
import { useApiData } from '../data.ts';
import { botsApi, projectsApi } from '../api.ts';

/** Owner share passed by the sidebar shell. */
export interface EaSidebarOwnerProps {
  readonly wide: boolean;
  readonly expandSidebar: () => void;
}

/** Session row the sidebar can open. */
export interface EaSessionRow {
  readonly id: string;
  readonly title: string;
  readonly updatedAt?: string;
}

/** Project with its own sessions. */
export interface EaProjectGroup {
  readonly project: Project;
  readonly sessions: readonly EaSessionRow[];
}

/** What the occupant needs from the plugin body. */
export interface EaSidebarInjected {
  readonly openSession: (sessionId: string) => void;
  readonly openPanel: (panelId: string) => void;
  readonly activePanelId: string | null;
  readonly currentSessionId: string | undefined;
  readonly currentBotId: string | undefined;
  readonly inboxCount: number;
  readonly projectMode: boolean;
  readonly onExitProject: () => void;
  readonly onOpenProject: (projectId: string) => void;
  readonly openBot: (botId: string) => void;
}

/** One Bot list row. */
function botRow(bot: Bot, active: boolean, onOpen: () => void): ReactNode {
  return (
    <button
      type="button"
      key={bot.id}
      className={`ea-side-row${active ? ' ea-side-row-active' : ''}`}
      onClick={onOpen}
      title={bot.role}
    >
      <span className="ea-side-avatar" style={{ background: bot.avatarColor ?? '#3d8bff' }}>
        {bot.name.slice(0, 1)}
      </span>
      <span className="ea-side-row-body">
        <span className="ea-side-row-title">{bot.name}</span>
        {bot.activity !== undefined && bot.activity !== '' ? (
          <span className="ea-side-row-sub">{bot.activity}</span>
        ) : null}
      </span>
    </button>
  );
}

/** Quick entry tile. */
function quickTile(key: string, label: string, badge: number | undefined, onClick: () => void): ReactNode {
  return (
    <button type="button" key={key} className="ea-quick" onClick={onClick} title={label}>
      <span className="ea-quick-dot" aria-hidden="true" />
      <span className="ea-quick-label">{label}</span>
      {badge !== undefined && badge > 0 ? <span className="ea-quick-badge">{badge}</span> : null}
    </button>
  );
}

/** Left-column occupant for the EA product. */
export function EaSidebar(props: EaSidebarOwnerProps & EaSidebarInjected): ReactNode {
  const { wide, expandSidebar, ...injected } = props;
  const bots = useApiData<Bot[]>('ea:bots', botsApi.list, { cacheMs: 8_000, pollMs: 20_000 });
  const projects = useApiData<Project[]>('ea:projects', projectsApi.list, { cacheMs: 8_000, pollMs: 20_000 });
  const [expanded, setExpanded] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!wide) return;
    expandSidebar();
  }, [wide, expandSidebar]);

  const lead = useMemo(() => (bots.data ?? []).find((bot) => bot.kind === 'lead'), [bots.data]);
  const workers = useMemo(() => (bots.data ?? []).filter((bot) => bot.kind === 'worker'), [bots.data]);

  if (!wide) {
    return (
      <div className="ea-side-rail">
        {(bots.data ?? []).slice(0, 8).map((bot) => (
          <button
            key={bot.id}
            type="button"
            className="ea-side-rail-dot"
            style={{ background: bot.avatarColor ?? '#3d8bff' }}
            title={bot.name}
            onClick={() => injected.openPanel('ea-bots')}
          >
            {bot.name.slice(0, 1)}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="ea-side">
      {injected.projectMode ? (
        <div className="ea-side-projects">
          <div className="ea-side-head">
            <button type="button" className="ea-side-back" onClick={injected.onExitProject} title="返回项目列表">←</button>
            <span className="ea-side-head-title">项目</span>
          </div>
          <button type="button" className="ea-side-new" onClick={() => injected.openPanel('ea-projects')}>＋ 新建项目</button>
          <div className="ea-side-label">工作区</div>
          <div className="ea-side-list">
            {(projects.data ?? []).map((project) => {
              const open = expanded === project.id;
              return (
                <div key={project.id} className="ea-side-group">
                  <button
                    type="button"
                    className="ea-side-group-head"
                    onClick={() => setExpanded(open ? undefined : project.id)}
                  >
                    <span className="ea-side-group-caret">{open ? '▾' : '▸'}</span>
                    <span className="ea-side-group-title">{project.name}</span>
                    <span className="ea-side-group-count">{project.summaries.taskCount}</span>
                  </button>
                  {open ? (
                    <div className="ea-side-group-body">
                      <button type="button" className="ea-side-row ea-side-row-sub-row" onClick={() => injected.onOpenProject(project.id)}>
                        <span className="ea-side-row-body">
                          <span className="ea-side-row-title">{project.name}</span>
                          <span className="ea-side-row-sub">{project.goal}</span>
                        </span>
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
            {(projects.data ?? []).length === 0 ? <div className="ea-side-empty">暂无项目</div> : null}
          </div>
        </div>
      ) : (
        <>
          <div className="ea-quick-grid">
            {quickTile('lead', lead?.name ?? '项目主管', undefined, () => {
              if (lead !== undefined) injected.openBot(lead.id);
            })}
            {quickTile('inbox', '收件箱', injected.inboxCount, () => injected.openPanel('ea-approvals'))}
            {quickTile('projects', '项目', projects.data?.length, () => injected.openPanel('ea-projects'))}
          </div>
          <div className="ea-side-head">
            <span className="ea-side-head-title">机器人</span>
            <span className="ea-side-head-count">{(bots.data ?? []).length} 个</span>
          </div>
          <div className="ea-side-list">
            {(bots.data ?? []).map((bot) => botRow(bot, injected.currentBotId === bot.id, () => injected.openBot(bot.id)))}
            {workers.length === 0 && lead === undefined ? <div className="ea-side-empty">暂无机器人</div> : null}
          </div>
        </>
      )}
      <div className="ea-side-foot">
        <span className="ea-side-foot-avatar" aria-hidden="true">U</span>
        <span className="ea-side-foot-name">Unicorn</span>
      </div>
    </div>
  );
}
