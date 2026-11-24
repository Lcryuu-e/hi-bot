/**
 * Project page: the level-two main column.
 *
 * The page keeps the project's own views (对话 / 任务 / 记忆 / 交付物 / 本体 / 设置)
 * and, in the 对话 view, renders the project's Bots above the native
 * conversation: the header states how many Bots are working and who they are.
 * @module @deepseek-ai/dsh-ea-ui/client/project/ProjectPage
 */

import type { ReactNode } from 'react'
import type { Bot, Project } from '@ea/shared'
import { projectsApi } from '../api.ts'
import { BotGlyph } from '../components/BotGlyph.tsx'
import { useApiData } from '../data.ts'
import { ProjectDetailPage } from '../pages/project-detail.tsx'
import { SettingsIcon } from '../icons.ts'

/** Props the project page needs from the plugin body. */
export interface ProjectPageProps {
  readonly projectId: string
  /** Return to the project list. */
  readonly onBack: () => void
  /** Open one of the project's Sessions. */
  readonly onOpenSession: (sessionId: string) => void
  /** Leave the open project (sidebar back). */
  readonly onClose: () => void
  /** Open the dedicated project configuration page. */
  readonly onOpenConfig: () => void
}

/** Avatar stack of the Bots working in this project. */
function BotStack({ bots }: { bots: readonly Bot[] }): ReactNode {
  if (bots.length === 0) return null
  return (
    <span className="ea-bot-stack" aria-label={`${bots.length} 个 Bot`}>
      {bots.slice(0, 4).map((bot) => (
        <span key={bot.id} className="ea-bot-stack-item" title={`${bot.name} · ${bot.role}`}>
          <BotGlyph color={bot.avatarColor ?? '#3d8bff'} size={20} />
        </span>
      ))}
      {bots.length > 4 ? <span className="ea-bot-stack-item ea-bot-stack-more">+{bots.length - 4}</span> : null}
    </span>
  )
}

/** Level-two main column. */
export function ProjectPage({ projectId, onBack, onOpenSession, onClose, onOpenConfig }: ProjectPageProps): ReactNode {
  const members = useApiData<Bot[]>(`ea:project-members:${projectId}`, () => projectsApi.members(projectId), {
    cacheMs: 6_000,
    pollMs: 15_000,
  })
  const project = useApiData<Project>(`ea:project:${projectId}`, () => projectsApi.get(projectId), {
    cacheMs: 6_000,
    pollMs: 15_000,
  })

  return (
    <div className="ea-project-page">
      <header className="ea-project-head">
        <div className="ea-project-head-main">
          <button type="button" className="ea-back" onClick={onBack}>项目</button>
          <h1 className="ea-project-title">{project.data?.name ?? '项目'}</h1>
          <span className="ea-project-working">
            {members.data !== undefined ? `${members.data.length} 个 Bot 在项目内` : ''}
          </span>
        </div>
        <div className="ea-project-head-actions">
          <button type="button" className="ea-btn" onClick={onOpenConfig}><SettingsIcon size={14} /> 项目配置</button>
          <BotStack bots={members.data ?? []} />
        </div>
      </header>
      <ProjectDetailPage
        projectId={projectId}
        onBack={onBack}
        onProjectGone={onClose}
      />
    </div>
  )
}
