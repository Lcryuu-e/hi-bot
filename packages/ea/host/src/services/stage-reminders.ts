/**
 * Stage acceptance reminders.
 *
 * The plan is authoritative; reminders only notify the lead (and IM when
 * bound), never release a stage.
 * @module @deepseek-ai/dsh-ea-host/services/stage-reminders
 */
import type { ProjectPlanStage, StageReminder } from '@ea/shared'
import { nowIso, type EnterpriseStore } from '../store.ts'
import type { AgentOrchestrator } from './agents.ts'

const OFFSETS = [3, 1, 0] as const

function localDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return year + '-' + month + '-' + day
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00') - Date.parse(from + 'T00:00:00')) / 86_400_000)
}

/** Periodically check approved plans for upcoming stage acceptance dates. */
export class StageReminderService {
  private timer: ReturnType<typeof setInterval> | undefined
  private running = false

  constructor(private readonly options: {
    store: EnterpriseStore
    orchestrator: Pick<AgentOrchestrator, 'notifyLead'>
    imDelivery?: { deliverRoutine: (sessionId: string, text: string, channel?: string) => Promise<boolean> }
    log?: (...args: unknown[]) => void
  }) {}

  start(intervalMs = 60_000): void {
    if (this.timer !== undefined) return
    this.timer = setInterval(() => { void this.check() }, intervalMs)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
  }

  private stageLabel(stage: ProjectPlanStage, tasksDone: number, tasksTotal: number): string {
    return stage.title + '（任务 ' + tasksDone + '/' + tasksTotal + '，状态 ' + stage.status + '）'
  }

  async check(now = new Date()): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      const today = localDate(now)
      for (const project of this.options.store.listProjects()) {
        if (project.status !== 'active') continue
        const plan = this.options.store.getProjectPlan(project.id)
        if (plan === undefined || plan.status !== 'approved') continue
        for (const stage of plan.stages) {
          if (stage.acceptedAt !== undefined) continue
          if (stage.acceptanceDate === undefined) continue
          const days = daysBetween(today, stage.acceptanceDate)
          if (!OFFSETS.includes(days as never)) continue
          const key = project.id + ':' + stage.id + ':' + stage.acceptanceDate + ':' + days
          if (this.options.store.getStageReminder(key) !== undefined) continue
          const tasks = this.options.store.listTasks(project.id).filter(task => stage.taskIds.includes(task.id))
          const done = tasks.filter(task => task.status === 'done').length
          const awaiting = tasks.filter(task => task.status === 'review').length
          const unfinished = tasks.filter(task => task.status !== 'done' && task.status !== 'review').length
          const message = [
            '[阶段验收提醒]',
            '项目：' + project.name,
            '阶段：' + this.stageLabel(stage, done, tasks.length),
            '验收日期：' + stage.acceptanceDate,
            days === 0 ? '今天需要验收。' : '距离验收还有 ' + days + ' 天。',
            awaiting > 0 ? '该阶段已有 ' + awaiting + ' 个任务交付，等待验收。' : '',
            unfinished > 0 ? '该阶段还有 ' + unfinished + ' 个任务未完成；到期不会自动放行。' : '',
          ].filter(Boolean).join('\n')
          this.options.store.appendMessage({
            id: 'msg_' + Math.random().toString(36).slice(2, 18),
            projectId: project.id,
            authorType: 'system',
            content: message,
            createdAt: nowIso(),
            updatedAt: nowIso(),
          })
          await this.options.orchestrator.notifyLead(project, message, { wake: false, source: 'ea-stage-reminder' })
          const lead = this.options.store.findSessionLink(link => link.kind === 'lead' && link.projectId === project.id)
          if (lead !== undefined && this.options.imDelivery !== undefined) {
            try { await this.options.imDelivery.deliverRoutine(lead.sessionId, message) } catch (error) { this.options.log?.('stage reminder IM failed', error) }
          }
          const reminder: StageReminder = { key, projectId: project.id, stageId: stage.id, acceptanceDate: stage.acceptanceDate, daysBefore: days, sentAt: nowIso() }
          this.options.store.setStageReminder(reminder)
        }
      }
    } catch (error) {
      this.options.log?.('stage reminder check failed', error)
    } finally {
      this.running = false
    }
  }
}
