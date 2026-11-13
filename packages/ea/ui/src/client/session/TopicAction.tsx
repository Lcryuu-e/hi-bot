/**
 * "New topic" action in the Session header.
 *
 * Long personal conversations mix unrelated tasks; this action starts a fresh
 * Session for the same Bot, carries the previous conclusion over, and leaves the
 * old conversation intact for history. Only Bot personal Sessions show it.
 * @module @deepseek-ai/dsh-ea-ui/client/session/TopicAction
 */
import { useState, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { botsApi } from '../api.ts'
import { useApiData } from '../data.ts'
import { useEaNavigation } from '../navigation.ts'

type TopicActionProps = Pick<PropsRuntime<'conversation.session.header.actions'>, 'sessionId'>

interface SessionLink {
  readonly sessionId: string
  readonly botId: string
  readonly kind: string
}

/** Header action that starts a fresh topic conversation for the current Bot. */
export function TopicAction({ sessionId }: TopicActionProps): ReactNode {
  const links = useApiData<SessionLink[]>('ea:session-links', botsApi.sessionLinks, {
    cacheMs: 10_000,
    pollMs: 20_000,
  })
  const navigation = useEaNavigation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const link = links.data?.find(item => item.sessionId === sessionId)
  if (link === undefined || link.kind !== 'personal') return null

  const start = (): void => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    void botsApi.newTopic(link.botId, sessionId)
      .then((result) => {
        if (navigation?.openSession !== undefined) navigation.openSession(result.sessionId)
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : String(cause))
      })
      .finally(() => { setBusy(false) })
  }

  return (
    <button
      type="button"
      className="ea-topic-action"
      onClick={start}
      disabled={busy}
      title={error ?? '总结当前对话并开启一段新话题；旧对话保留可回溯'}
    >
      {busy ? '创建中…' : '新话题'}
    </button>
  )
}
