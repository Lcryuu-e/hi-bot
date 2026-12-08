/**
 * Project context in the native Session header.
 *
 * Opening a project Session leaves the shell's own header in place; these seats
 * add what the product header states: how many Bots are working and who they
 * are. All of them render nothing outside a project Session, and the project
 * page itself is reached from the Session header's menu.
 * @module @deepseek-ai/dsh-ea-ui/client/project/ProjectSessionHeader
 */

import { useEffect, useState, type ReactNode } from 'react'
import type { Bot, Project, ProjectExecutionPlan, Task } from '@ea/shared'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { botsApi, projectsApi } from '../api.ts'
import { ProjectConfigDialog } from './ProjectConfigDialog.tsx'
import { BotGlyph } from '../components/BotGlyph.tsx'
import { Drawer } from '../components.ts'
import { ProjectPlanPanel } from '../pages/project-plan.tsx'
import { useApiData } from '../data.ts'

type StatusProps = Pick<PropsRuntime<'conversation.session.header.actions'>, 'sessionId'>
type HintProps = Pick<PropsRuntime<'conversation.input.dock'>, 'sessionId'>
type AvatarsProps = Pick<PropsRuntime<'conversation.session.header.utilities'>, 'sessionId'>

interface SessionLink {
  readonly sessionId: string
  readonly botId: string
  readonly kind: string
  readonly projectId?: string | null
}

/** Project Session link for the on-screen Session, when it belongs to one. */
function useProjectLink(sessionId: string): SessionLink | undefined {
  const links = useApiData<SessionLink[]>('ea:session-links', botsApi.sessionLinks, {
    cacheMs: 10_000,
    pollMs: 20_000,
  })
  return links.data?.find(link => link.sessionId === sessionId && link.projectId !== null && link.projectId !== undefined)
}

/** Project owning the on-screen Session, when it belongs to one. */
function useProjectId(sessionId: string): string | undefined {
  return useProjectLink(sessionId)?.projectId ?? undefined
}

/** Tasks of the project the Session belongs to. */
function useProjectTasks(projectId: string | undefined): Task[] {
  const tasks = useApiData<Task[]>(
    projectId === undefined ? 'ea:project-tasks:none' : `ea:project-tasks:${projectId}`,
    () => (projectId === undefined ? Promise.resolve([]) : projectsApi.tasks(projectId)),
    { enabled: projectId !== undefined, cacheMs: 6_000, pollMs: 15_000 },
  )
  return tasks.data ?? []
}

/** Bots currently executing or waiting for input, in assignee order. */
function workingBotIds(tasks: readonly Task[]): string[] {
  const ids: string[] = []
  for (const task of tasks) {
    if (task.status !== 'planning' && task.status !== 'running' && task.status !== 'waiting_input') continue
    if (task.assigneeBotId !== undefined && !ids.includes(task.assigneeBotId)) ids.push(task.assigneeBotId)
  }
  return ids
}

/** Header status text: how many Bots are working in the Session's project. */
export function ProjectSessionStatus({ sessionId }: StatusProps): ReactNode {
  const projectId = useProjectId(sessionId)
  const tasks = useProjectTasks(projectId)
  useEffect(() => {
    document.body.dataset.eaProjectSession = projectId === undefined ? '0' : '1'
    if (projectId === undefined) {
      const timer = window.setTimeout(() => {
        const selected = [...document.querySelectorAll<HTMLElement>('[role="tab"]')]
          .find(item => item.getAttribute('aria-selected') === 'true' && item.textContent?.includes('执行计划') === true)
        if (selected !== undefined) {
          const chat = [...document.querySelectorAll<HTMLElement>('[role="tab"]')]
            .find(item => item.textContent?.trim() === '对话')
          chat?.click()
        }
      }, 0)
      return () => { window.clearTimeout(timer); delete document.body.dataset.eaProjectSession }
    }
    return () => { delete document.body.dataset.eaProjectSession }
  }, [projectId])
  if (projectId === undefined) return null
  const working = workingBotIds(tasks).length
  return (
    <span className="ea-project-working">
      {working > 0 ? `· ${working} 个 Bot 正在工作` : ''}
    </span>
  )
}

/** A stable acceptance entry that does not depend on the plan tab being present. */
export function ProjectStageAccept({ sessionId }: StatusProps): ReactNode {
  const projectId = useProjectId(sessionId)
  const plan = useApiData<ProjectExecutionPlan | null>(
    projectId === undefined ? 'ea:header-plan:none' : `ea:header-plan:${projectId}`,
    () => (projectId === undefined ? Promise.resolve(null) : projectsApi.plan(projectId)),
    { enabled: projectId !== undefined, cacheMs: 2_000, pollMs: 10_000 },
  )
  const tasks = useProjectTasks(projectId)
  const [open, setOpen] = useState(false)
  const pending = (plan.data?.stages ?? []).filter(stage => stage.status === 'awaiting_acceptance' && stage.acceptanceBy === 'user')
  if (projectId === undefined) return null
  return (
    <>
      <button type="button" className="ea-btn ea-btn-sm ea-stage-accept-trigger" onClick={() => setOpen(true)}>
        {pending.length > 0 ? `阶段验收 ${pending.length}` : '执行计划'}
      </button>
      <Drawer open={open} title="阶段验收" subtitle="用户验收阶段；主 Bot 不能代签" onClose={() => setOpen(false)} width={900}>
        <ProjectPlanPanel projectId={projectId} tasks={tasks} />
      </Drawer>
    </>
  )
}

/** Ambient hint and project configuration entry above the project composer. */
export function ProjectComposerHint({ sessionId }: HintProps): ReactNode {
  const link = useProjectLink(sessionId)
  const [open, setOpen] = useState(false)
  const project = useApiData<Project | undefined>(
    link?.projectId ? `ea:hint-project:${link.projectId}` : 'ea:hint-project:none',
    () => (link?.projectId ? projectsApi.get(link.projectId) : Promise.resolve(undefined)),
    { enabled: link?.projectId !== undefined, cacheMs: 5_000 },
  )
  useEffect(() => {
    const handler = (event: Event): void => {
      const projectId = (event as CustomEvent<string>).detail
      if (projectId === link?.projectId) setOpen(true)
    }
    window.addEventListener('ea:project-config', handler)
    return () => window.removeEventListener('ea:project-config', handler)
  }, [link?.projectId])
  useEffect(() => {
    if (link === undefined || link.kind !== 'lead') return
    const input = document.querySelector<HTMLElement>('[data-composer-input]')
    if (input === null) return
    const original = input.getAttribute('data-placeholder') ?? ''
    const suffix = '，主 Bot 会自动拆步并指派子 Bot，Enter 发送'
    const next = original.endsWith(suffix) ? original : `${original}${suffix}`
    input.setAttribute('data-placeholder', next)
    input.setAttribute('aria-label', next)
    return () => {
      input.setAttribute('data-placeholder', original)
      input.setAttribute('aria-label', original)
    }
  }, [link?.kind])
  if (link === undefined || link.kind !== 'lead') return null
  return project.data === undefined ? null : (
    <ProjectConfigDialog project={project.data} open={open} onClose={() => { setOpen(false); project.refresh() }} />
  )
}

/** Header avatar stack: the working Bots, or the project's members when idle. */
export function ProjectSessionAvatars({ sessionId }: AvatarsProps): ReactNode {
  const projectId = useProjectId(sessionId)
  const tasks = useProjectTasks(projectId)
  const members = useApiData<Bot[]>(
    projectId === undefined ? 'ea:project-members:none' : `ea:project-members:${projectId}`,
    () => (projectId === undefined ? Promise.resolve([]) : projectsApi.members(projectId)),
    { enabled: projectId !== undefined, cacheMs: 6_000, pollMs: 15_000 },
  )
  if (projectId === undefined) return null
  const working = workingBotIds(tasks)
  const listed = members.data ?? []
  const shown = (working.length > 0 ? listed.filter(bot => working.includes(bot.id)) : listed).slice(0, 4)
  if (shown.length === 0) return null
  return (
    <span className="ea-bot-stack ea-session-bots" aria-label={`${shown.length} 个 Bot`}>
      {shown.map(bot => (
        <span key={bot.id} className="ea-bot-stack-item" title={`${bot.name} · ${bot.role}`}>
          <BotGlyph color={bot.avatarColor ?? '#3d8bff'} size={20} />
        </span>
      ))}
    </span>
  )
}
