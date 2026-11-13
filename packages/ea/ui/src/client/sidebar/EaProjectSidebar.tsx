/**
 * Project sidebar: the level-two shape of the left column.
 *
 * Shows the project header, a create entry, and the project's own Sessions under
 * their Bot, which is the tree the design asks for. The level-one Bot shape stays
 * in {@link EaSidebar}.
 * @module @deepseek-ai/dsh-ea-ui/client/sidebar/EaProjectSidebar
 */

import { useEffect, type ReactNode } from 'react'
import { botsApi, projectsApi } from '../api.ts'
import { useApiData } from '../data.ts'
import { relativeTime } from '../data.ts'

/** Props the project shape needs from the plugin body. */
export interface EaProjectSidebarProps {
  readonly wide: boolean
  readonly expandSidebar: () => void
  /** Project currently open. */
  readonly projectId: string
  /** Session the tree has selected, for the active row. */
  readonly sessionId: string | undefined
  /** Durable display titles keyed by Session id, from the shell's Session list. */
  readonly sessionTitles?: Readonly<Record<string, string>>
  /** Leave the project and return to the first level. */
  readonly onBack: () => void
  /** Open a Session in the conversation column. */
  readonly onOpenSession: (sessionId: string) => void
  /** Create a new Session inside the project. */
  readonly onNewSession: () => void
  /** Open the project page (tabs), reachable even when the lead Session is blank. */
  readonly onOpenProjectPage: () => void
}

/** One Session row under the project. */
function sessionRow(
  key: string,
  title: string,
  subtitle: string,
  active: boolean,
  onOpen: () => void,
): ReactNode {
  return (
    <button
      type="button"
      key={key}
      className={`ea-side-row${active ? ' ea-side-row-active' : ''}`}
      onClick={onOpen}
      title={title}
    >
      <span className="ea-side-row-body">
        <span className="ea-side-row-title">{title}</span>
        <span className="ea-side-row-sub">{subtitle}</span>
      </span>
    </button>
  )
}

/** Level-two left column: the open project and its Sessions. */
export function EaProjectSidebar(props: EaProjectSidebarProps): ReactNode {
  const { wide, expandSidebar, projectId, sessionId, sessionTitles, onBack, onOpenSession, onNewSession, onOpenProjectPage } = props
  const project = useApiData(`ea:project:${projectId}`, () => projectsApi.get(projectId), {
    cacheMs: 5_000,
    pollMs: 15_000,
  })
  const sessions = useApiData(`ea:project-sessions:${projectId}`, () => projectsApi.sessions(projectId), {
    cacheMs: 4_000,
    pollMs: 10_000,
  })
  const bots = useApiData('ea:bots', botsApi.list, { cacheMs: 10_000, pollMs: 20_000 })

  useEffect(() => {
    if (!wide) return
    expandSidebar()
  }, [wide, expandSidebar])

  if (!wide) {
    return (
      <div className="ea-side-rail">
        <button type="button" className="ea-side-rail-dot" style={{ background: '#3d8bff' }} title="返回项目列表" onClick={onBack}>
          ←
        </button>
      </div>
    )
  }

  const botName = (botId: string): string => bots.data?.find((bot) => bot.id === botId)?.name ?? 'Bot'
  const workspaceBase = (project.data?.workspacePath ?? '').split('/').filter(Boolean).at(-1)
  const titleOf = (row: { sessionId: string; kind: string; botId: string }): string => {
    const durable = sessionTitles?.[row.sessionId]
    if (durable !== undefined && durable !== workspaceBase) return durable
    return row.kind === 'lead'
      ? `${botName(row.botId)} · 项目对话`
      : `${botName(row.botId)} · ${row.kind === 'worker' ? '任务执行' : '个人会话'}`
  }
  const rows = [...(sessions.data ?? [])].sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === 'lead' ? -1 : right.kind === 'lead' ? 1 : 0
    return right.createdAt.localeCompare(left.createdAt)
  })

  return (
    <div className="ea-side ea-side-projects">
      <div className="ea-side-head">
        <button type="button" className="ea-side-back" onClick={onBack} title="返回项目列表">←</button>
        <span className="ea-side-head-title">项目</span>
      </div>
      <button type="button" className="ea-side-new" onClick={onNewSession}>＋ 新建会话</button>
      <div className="ea-side-label">
        {project.data?.name ?? '加载中…'}
        <span className="ea-side-label-count">{rows.length}</span>
        <button type="button" className="ea-side-project-page" onClick={onOpenProjectPage}>项目页</button>
      </div>
      <div className="ea-side-group">
        <div className="ea-side-group-body">
          {rows.map((row) => sessionRow(
            row.sessionId,
            titleOf(row),
            relativeTime(row.createdAt),
            row.sessionId === sessionId,
            () => onOpenSession(row.sessionId),
          ))}
          {rows.length === 0 ? <div className="ea-side-empty">还没有会话</div> : null}
        </div>
      </div>
    </div>
  )
}
