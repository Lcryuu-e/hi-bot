/** Project attention queue: only items that need a human decision. */
import { useState, type ReactNode } from 'react'
import type { Attention, Project } from '@ea/shared'
import { attentionApi } from '../api.ts'
import { useApiData, useMutate } from '../data.tsx'
import { useToast } from '../toast.ts'
import { Badge, EmptyState, Field, LoadingBlock, TextArea, TimeAgo } from '../components.tsx'

const KIND_LABEL: Record<Attention['kind'], string> = {
  decision: '待决策',
  blocked: '阻塞',
  acceptance: '待验收',
  risk: '风险',
  stalled: '停滞',
  budget: '预算',
}

/** Render and answer the project's open attention items. */
export function ProjectAttention({ project }: { project: Project }): ReactNode {
  const toast = useToast()
  const { pending, run } = useMutate()
  const resource = useApiData<Attention[]>(`project:${project.id}:attention`, () => attentionApi.list({ projectId: project.id, status: 'open' }), { pollMs: 15_000, cacheMs: 2_000 })
  const [answer, setAnswer] = useState<Record<string, string>>({})

  const submit = (item: Attention, optionId?: string) => {
    const text = answer[item.id]?.trim() ?? ''
    if (!text) return
    void run(`attention-${item.id}`, () => attentionApi.answer(item.id, {
      answer: text,
      ...(optionId === undefined ? {} : { optionId }),
    }), {
      onSuccess: (updated) => {
        setAnswer(current => ({ ...current, [item.id]: '' }))
        resource.refresh()
        if (updated.deliveryStatus === 'failed') toast.push('err', updated.deliveryError ?? '已记录决定，但主 Bot 未收到')
        else toast.push('ok', '已回复，主 Bot 会继续处理')
      },
      onError: message => toast.push('err', message),
    })
  }

  const cancel = (item: Attention) => {
    void run(`cancel-${item.id}`, () => attentionApi.cancel(item.id), {
      onSuccess: () => {
        resource.refresh()
        toast.push('ok', '已取消')
      },
      onError: message => toast.push('err', message),
    })
  }

  if (resource.loading && (resource.data ?? []).length === 0) return <LoadingBlock label="加载待你决定的事项…" />
  const items = resource.data ?? []
  return (
    <div className="ea-attention">
      <div className="ea-attention-head">
        <div>
          <h2 className="ea-name">待你决定</h2>
          <p className="ea-muted">只有阻塞、验收异常、风险、停滞和预算事项会进入这里；普通进度不打扰。</p>
        </div>
        <Badge tone={items.length > 0 ? 'warn' : 'muted'}>{items.length} 项</Badge>
      </div>
      {items.length === 0 ? (
        <EmptyState title="没有需要你决定的事项" description="Worker 会继续执行；需要你拍板时才会出现在这里。" />
      ) : (
        <div className="ea-attention-list">
          {items.map(item => (
            <section className="ea-attention-card" key={item.id}>
              <div className="ea-attention-card-head">
                <Badge tone={item.kind === 'blocked' || item.kind === 'stalled' ? 'warn' : 'purple'}>{KIND_LABEL[item.kind]}</Badge>
                <span className="ea-attention-time"><TimeAgo iso={item.createdAt} /></span>
              </div>
              <h3 className="ea-attention-question">{item.question}</h3>
              {item.context ? <p className="ea-attention-context">{item.context}</p> : null}
              {item.evidence.length > 0 ? (
                <div className="ea-attention-evidence">
                  {item.evidence.map((line, index) => <code className="ea-code" key={index}>{line}</code>)}
                </div>
              ) : null}
              {item.options.length > 0 ? (
                <div className="ea-attention-options">
                  {item.options.map(option => (
                    <button
                      className="ea-btn ea-btn-sm"
                      key={option.id}
                      disabled={pending === `attention-${item.id}`}
                      onClick={() => submit(item, option.id)}
                      title={option.description}
                    >{option.label}</button>
                  ))}
                </div>
              ) : null}
              <Field label="回复">
                <TextArea
                  value={answer[item.id] ?? ''}
                  onChange={value => setAnswer(current => ({ ...current, [item.id]: value }))}
                  rows={2}
                  placeholder="写清你的决定；回复后会送到主 Bot。"
                />
              </Field>
              <div className="ea-control-actions">
                <button className="ea-btn ea-btn-primary" disabled={pending === `attention-${item.id}` || !(answer[item.id]?.trim())} onClick={() => submit(item)}>提交回复</button>
                <button className="ea-btn" disabled={pending === `cancel-${item.id}`} onClick={() => cancel(item)}>取消</button>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
