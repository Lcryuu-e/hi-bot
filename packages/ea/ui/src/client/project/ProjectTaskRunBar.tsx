/** One-line project worker handoff bar, above the project composer. */
import { useState, type ReactNode } from 'react'
import type { Bot, Task } from '@ea/shared'
import { BotGlyph } from '../components/BotGlyph.tsx'

/**
 * Show running project tasks without exposing child Sessions.
 * @param props - project tasks, member Bots, and task-tab opener.
 * @returns compact handoff strip or null.
 */
export function ProjectTaskRunBar({ tasks, members, onOpenTasks }: {
  tasks: Task[]
  members: Bot[]
  onOpenTasks: () => void
}): ReactNode {
  const [dismissed, setDismissed] = useState('')
  const active = tasks.filter(task => task.status === 'planning' || task.status === 'running' || task.status === 'waiting_input' || task.status === 'review')
  if (active.length === 0) return null
  const signature = active.map(task => task.id).sort().join('|')
  if (signature === dismissed) return null
  const names = [...new Set(active.map(task => task.assigneeBotId ?? '未指派'))]
  const shown = names.slice(0, 2)
  const extra = names.length - shown.length
  const nameFor = (id: string): string => members.find(bot => bot.id === id)?.name ?? (id === '未指派' ? '未指派' : id)
  const botFor = (id: string): Bot | undefined => members.find(bot => bot.id === id)
  return (
    <div
      className="ea-active-tasks"
      role="button"
      tabIndex={0}
      aria-label="打开项目任务"
      onClick={onOpenTasks}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpenTasks()
        }
      }}
    >
      <span className="ea-active-pulse" aria-hidden="true" />
      <span className="ea-active-bots">
        {shown.map(id => (
          <span className="ea-active-bot" key={id}>
            <BotGlyph color={botFor(id)?.avatarColor ?? '#7b61ff'} size={16} />
            <strong>{nameFor(id)}</strong>
          </span>
        ))}
        {extra > 0 ? <span className="ea-active-extra">+{extra}</span> : null}
      </span>
      <span className="ea-active-copy">
        已接棒，<strong>{active.length}</strong>个任务{active.length === 1 ? '进行中' : '并行中'}，主bot全程接管
      </span>
      <button
        type="button"
        className="ea-active-close"
        aria-label="关闭后台任务状态条"
        onClick={(event) => {
          event.stopPropagation()
          setDismissed(signature)
        }}
      >×</button>
    </div>
  )
}
