/**
 * Canvas node card: the flow step's title, its deliverable/acceptance badges,
 * and the left/right connection handles.
 */
import type { ReactNode } from 'react'
import { Handle, Position } from '@xyflow/react'
import type { FlowNodeData } from './model.ts'

/** Props the editor and the read-only project view pass to a node card. */
export interface FlowNodeCardProps {
  data: FlowNodeData & {
    /** Status label shown in the project's read-only view. */
    status?: string
    /** Whether editing controls render. */
    editable?: boolean
  }
  selected?: boolean
}

/** Render one flow node. */
export function FlowNodeCard({ data, selected }: FlowNodeCardProps): ReactNode {
  return (
    <div className={`ea-flow-node${selected ? ' ea-flow-node-selected' : ''}${data.status !== undefined ? ` ea-flow-node-${data.status}` : ''}`}>
      <Handle type="target" position={Position.Left} className="ea-flow-handle" />
      <div className="ea-flow-node-head">
        <span className="ea-flow-node-title">{data.title}</span>
        {data.editable !== false ? (
          <button type="button" className="ea-flow-node-remove" aria-label="删除节点" onClick={(event) => { event.stopPropagation(); data.onRemove() }}>×</button>
        ) : null}
      </div>
      <div className="ea-flow-node-meta">
        {data.outputCount > 0 ? <span className="ea-flow-node-badge">📄 {data.outputCount}</span> : null}
        {data.acceptanceCount > 0 ? <span className="ea-flow-node-badge">✅ {data.acceptanceCount}</span> : null}
        {data.approval ? <span className="ea-flow-node-badge ea-flow-node-badge-warn">⚠ 审批</span> : null}
        {data.status !== undefined ? <span className={`ea-flow-node-status ea-flow-node-status-${data.status}`}>{statusLabel(data.status)}</span> : null}
      </div>
      <Handle type="source" position={Position.Right} className="ea-flow-handle" />
    </div>
  )
}

function statusLabel(status: string): string {
  if (status === 'done') return '已完成'
  if (status === 'running') return '进行中'
  if (status === 'review') return '待验收'
  if (status === 'blocked') return '阻塞'
  return '待开始'
}
