/** Cross-project attention inbox behind the sidebar header. */
import { useMemo, useState, type ReactNode } from 'react'
import type { Attention, Project } from '@ea/shared'
import { attentionApi, projectsApi } from '../api.ts'
import { useApiData, useMutate } from '../data.ts'
import { useToast } from '../toast.ts'
import { Badge, EmptyState, Field, LoadingBlock, Page, PageHeader, TextArea, TimeAgo } from '../components.ts'
import { AlertIcon } from '../icons.ts'

const KIND_LABEL: Record<Attention['kind'], string> = {
  decision: '待决策', blocked: '阻塞', acceptance: '待验收', risk: '风险', stalled: '停滞', budget: '预算',
}

/** Open Attention items across projects, with inline answers. */
export function AttentionInboxPanel(): ReactNode {
  const toast = useToast()
  const { pending, run } = useMutate()
  const attention = useApiData<Attention[]>('ea:attention:open', () => attentionApi.list({ status: 'open' }), { cacheMs: 3_000, pollMs: 15_000 })
  const projects = useApiData<Project[]>('ea:attention:projects', projectsApi.list, { cacheMs: 20_000 })
  const [answer, setAnswer] = useState<Record<string, string>>({})
  const names = useMemo(() => new Map((projects.data ?? []).map(project => [project.id, project.name])), [projects.data])

  const submit = (item: Attention) => {
    const text = answer[item.id]?.trim() ?? ''
    if (!text) return
    void run(`attention-${item.id}`, () => attentionApi.answer(item.id, { answer: text }), {
      onSuccess: (updated) => {
        setAnswer(current => ({ ...current, [item.id]: '' }))
        attention.refresh()
        if (updated.deliveryStatus === 'failed') toast.push('err', updated.deliveryError ?? '已记录决定，但主 Bot 未收到')
        else toast.push('ok', '已回复，主 Bot 会继续处理')
      },
      onError: message => toast.push('err', message),
    })
  }

  const items = attention.data ?? []
  return (
    <Page className="ea-page-scroll">
      <PageHeader title="待你决定" subtitle="跨项目的阻塞、验收异常、风险和停滞事项；普通进度不会出现在这里。" />
      {attention.loading && items.length === 0 ? <LoadingBlock label="加载待你决定的事项…" /> : items.length === 0 ? (
        <EmptyState icon={<AlertIcon size={26} />} title="没有需要你决定的事项" description="Worker 会继续执行；需要拍板时才会出现在这里。" />
      ) : (
        <div className="ea-attention-list">
          {items.map(item => (
            <section className="ea-attention-card" key={item.id}>
              <div className="ea-attention-card-head">
                <Badge tone={item.kind === 'blocked' || item.kind === 'stalled' || item.kind === 'budget' ? 'warn' : 'purple'}>{KIND_LABEL[item.kind]}</Badge>
                <span className="ea-attention-time">{names.get(item.projectId ?? '') ?? item.projectId ?? '个人页'} · <TimeAgo iso={item.createdAt} /></span>
              </div>
              <h3 className="ea-attention-question">{item.question}</h3>
              {item.context ? <p className="ea-attention-context">{item.context}</p> : null}
              {item.evidence.length > 0 ? <div className="ea-attention-evidence">{item.evidence.map((line, index) => <code className="ea-code" key={index}>{line}</code>)}</div> : null}
              <Field label="回复">
                <TextArea value={answer[item.id] ?? ''} onChange={value => setAnswer(current => ({ ...current, [item.id]: value }))} rows={2} placeholder="写清你的决定；回复后会送到主 Bot。" />
              </Field>
              <div className="ea-control-actions">
                <button className="ea-btn ea-btn-primary" disabled={pending === `attention-${item.id}` || !(answer[item.id]?.trim())} onClick={() => submit(item)}>提交回复</button>
                <button className="ea-btn" disabled={pending === `attention-${item.id}`} onClick={() => {
                  void run(`attention-${item.id}`, () => attentionApi.cancel(item.id), {
                    onSuccess: () => { attention.refresh(); toast.push('ok', '已忽略该事项') },
                    onError: message => toast.push('err', message),
                  })
                }}>忽略</button>
              </div>
            </section>
          ))}
        </div>
      )}
    </Page>
  )
}
