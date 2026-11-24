/** Dedicated project configuration page, separate from creation. */
import { useEffect, useState, type ReactNode } from 'react'
import type { Bot, BusinessFlow, Project } from '@ea/shared'
import { botsApi, flowsApi, projectsApi } from '../api.ts'
import { useApiData } from '../data.ts'
import { useToast } from '../toast.ts'
import { Badge, Checkbox, Field, Page, PageHeader, Select, TextArea, TextInput } from '../components.tsx'

/**
 * Edit project-level settings without cluttering creation.
 * @param props - project to configure and a back callback.
 * @returns configuration page.
 */
export function ProjectConfigPage({ projectId, onBack }: { projectId: string; onBack: () => void }): ReactNode {
  const toast = useToast()
  const projectRes = useApiData<Project>(`ea:project-config:${projectId}`, () => projectsApi.get(projectId), { cacheMs: 0 })
  const botsRes = useApiData<Bot[]>('ea:project-config-bots', botsApi.list, { cacheMs: 10_000 })
  const flowsRes = useApiData<BusinessFlow[]>('ea:project-config-flows', flowsApi.list, { cacheMs: 10_000 })
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [scope, setScope] = useState('')
  const [criteria, setCriteria] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [flowId, setFlowId] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const project = projectRes.data
    if (project === undefined) return
    setName(project.name)
    setGoal(project.goal)
    setScope(project.scope)
    setCriteria(project.successCriteria.join('\n'))
    setMemberIds(project.memberBotIds)
    setFlowId(project.flowId ?? '')
  }, [projectRes.data])

  const save = (): void => {
    if (busy) return
    setBusy(true)
    void projectsApi.patch(projectId, {
      name: name.trim(),
      goal: goal.trim(),
      scope,
      successCriteria: criteria.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
      memberBotIds: memberIds,
      ...(flowId === '' ? {} : { flowId }),
    }).then(() => {
      toast.push('ok', '项目配置已保存')
      projectRes.refresh()
    }).catch((error: unknown) => {
      toast.push('err', error instanceof Error ? error.message : String(error))
    }).finally(() => { setBusy(false) })
  }

  const workers = (botsRes.data ?? []).filter(bot => bot.kind === 'worker' && bot.enabled)
  return (
    <Page>
      <PageHeader
        title="项目配置"
        subtitle="目标、范围、验收标准和参与 Bot 都在这里维护"
        back={{ label: '返回项目', onClick: onBack }}
        actions={<button className="ea-btn ea-btn-primary" onClick={save} disabled={busy}>{busy ? '保存中…' : '保存配置'}</button>}
      />
      <div className="ea-project-config">
        <Field label="项目名称" required><TextInput value={name} onChange={setName} /></Field>
        <Field label="项目目标" required hint="主 Bot 用这句判断交付边界">
          <TextArea value={goal} onChange={setGoal} rows={3} />
        </Field>
        <Field label="范围" hint="可选：明确不做什么"><TextArea value={scope} onChange={setScope} rows={2} /></Field>
        <Field label="成功标准" hint="每行一条，主 Bot 验收时使用">
          <TextArea value={criteria} onChange={setCriteria} rows={4} />
        </Field>
        <Field label="业务流" hint="首次应用会生成流程任务；留空则不使用业务流">
          <Select
            value={flowId}
            onChange={setFlowId}
            options={[{ value: '', label: '不使用业务流' }, ...(flowsRes.data ?? []).filter(flow => flow.enabled).map(flow => ({ value: flow.id, label: `${flow.name}（${flow.graph.nodes.length} 节点）` }))]}
          />
        </Field>
        <Field label="参与子 Bot" hint="可随时增减，不限制数量">
          <div className="ea-project-members-picker">
            {workers.map(bot => (
              <Checkbox
                key={bot.id}
                checked={memberIds.includes(bot.id)}
                onChange={(checked) => setMemberIds(current => checked ? [...current, bot.id] : current.filter(id => id !== bot.id))}
                label={<><strong>{bot.name}</strong><span className="ea-muted"> · {bot.role}</span></>}
              />
            ))}
          </div>
        </Field>
        <div className="ea-config-note"><Badge tone="info">自动保存前请点右上角保存配置</Badge></div>
      </div>
    </Page>
  )
}
