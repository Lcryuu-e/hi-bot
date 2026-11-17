/**
 * Business flow list: create, duplicate, delete, and open the canvas editor.
 */
import { useState, type ReactNode } from 'react'
import type { BusinessFlow } from '@ea/shared'
import { flowsApi } from '../../api.ts'
import { Badge, EmptyState, ErrorBanner } from '../../components.tsx'
import { invalidate, useApiData } from '../../data.ts'
import { FlowEditor } from './FlowEditor.tsx'
import { createEmptyNode } from './model.ts'

/** Props of the flow list. */
export interface FlowListProps {
  /** Called when the list wants to leave the editor (optional). */
  onEditingChange?: (editing: boolean) => void
}

function nodeCount(flow: BusinessFlow): number {
  return flow.graph.nodes.length
}

function docCount(flow: BusinessFlow): number {
  return flow.graph.nodes.reduce((total, node) => total + node.outputs.length, 0)
}

/** Render the flow list or the editor. */
export function FlowList({ onEditingChange }: FlowListProps): ReactNode {
  const flows = useApiData<BusinessFlow[]>('ea:flows', flowsApi.list, { cacheMs: 4_000 })
  const [editing, setEditing] = useState<BusinessFlow | undefined>(undefined)
  const [busy, setBusy] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  const setEditor = (flow: BusinessFlow | undefined): void => {
    setEditing(flow)
    onEditingChange?.(flow !== undefined)
  }

  const create = (): void => {
    setBusy('create')
    setError(undefined)
    void flowsApi.create({
      name: '未命名业务流',
      graph: { nodes: [createEmptyNode(1, { x: 120, y: 80 })], edges: [] },
    }).then((flow) => {
      invalidate('ea:flows')
      setEditor(flow)
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(undefined))
  }

  const duplicate = (flow: BusinessFlow): void => {
    setBusy(flow.id)
    setError(undefined)
    void flowsApi.create({
      name: `${flow.name}（副本）`,
      description: flow.description,
      enabled: flow.enabled,
      ontologyDomain: flow.ontologyDomain,
      project: flow.project,
      docPolicy: flow.docPolicy,
      graph: flow.graph,
    }).then(() => { invalidate('ea:flows') })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(undefined))
  }

  const remove = (flow: BusinessFlow): void => {
    if (!window.confirm(`删除业务流「${flow.name}」？已建项目不受影响（它们保留创建时的流程快照）。`)) return
    setBusy(flow.id)
    setError(undefined)
    void flowsApi.remove(flow.id).then(() => { invalidate('ea:flows') })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(undefined))
  }

  if (editing !== undefined) {
    return (
      <FlowEditor
        flow={editing}
        onBack={() => { setEditor(undefined); flows.refresh() }}
        onSaved={(saved) => { setEditing(saved); invalidate('ea:flows') }}
      />
    )
  }

  const items = flows.data ?? []
  return (
    <div className="ea-flow-list">
      <div className="ea-flow-list-head">
        <p className="ea-role">预设业务流：节点是步骤，箭头是依赖；节点上可绑定交付文档与验收标准。建项目时选择即可套用。</p>
      </div>
      <div className="ea-flow-list-actions">
        <button type="button" className="ea-btn" onClick={create} disabled={busy !== undefined}>
          {busy === 'create' ? '创建中…' : '＋ 新建业务流'}
        </button>
      </div>
      {error !== undefined ? <ErrorBanner message={error} /> : null}
      {flows.error !== undefined ? <ErrorBanner message={flows.error} onRetry={flows.refresh} /> : null}
      {items.length === 0 && !flows.loading ? (
        <EmptyState title="还没有业务流" description="新建一个，把步骤、交付文档与验收标准画出来。" />
      ) : null}
      <div className="ea-flow-cards">
        {items.map(flow => (
          <div className="ea-flow-card" key={flow.id}>
            <div className="ea-flow-card-head">
              <span className="ea-flow-card-name">{flow.name}</span>
              <Badge tone={flow.enabled ? 'ok' : 'warn'}>{flow.enabled ? '启用' : '停用'}</Badge>
            </div>
            <p className="ea-flow-card-desc">{flow.description || '未填写说明'}</p>
            <div className="ea-flow-card-meta">{nodeCount(flow)} 节点 · {docCount(flow)} 份文档 · 审批 {flow.graph.nodes.filter(node => node.approval).length} 处</div>
            <div className="ea-flow-card-actions">
              <button type="button" className="ea-btn ea-btn-sm ea-btn-primary" onClick={() => setEditor(flow)}>编辑流程</button>
              <button type="button" className="ea-btn ea-btn-sm" onClick={() => duplicate(flow)} disabled={busy !== undefined}>复制</button>
              <button type="button" className="ea-btn ea-btn-sm" onClick={() => remove(flow)} disabled={busy !== undefined}>删除</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
