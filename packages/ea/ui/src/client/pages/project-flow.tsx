/**
 * Project flow: a read-only canvas of the business flow the project was created
 * from, colored by each node task's status.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { MarkerType, ReactFlow, ReactFlowProvider, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { Project, Task } from '@ea/shared'
import { Badge, EmptyState, TaskStatusBadge } from '../components.tsx'
import { FlowNodeCard } from '../settings/flows/FlowNodeCard.tsx'
import { FLOW_NODE_TYPE, type FlowNodeData } from '../settings/flows/model.ts'

const nodeTypes = { [FLOW_NODE_TYPE]: FlowNodeCard as never }

function nodeStatus(task: Task | undefined, tasks: Task[]): string {
  if (task === undefined) return 'todo'
  if (task.status === 'done') return 'done'
  if (task.status === 'planning' || task.status === 'running' || task.status === 'waiting_input') return 'running'
  if (task.status === 'review') return 'review'
  const blocked = task.dependsOn.some(id => tasks.find(item => item.id === id)?.status !== 'done')
  return blocked ? 'blocked' : 'todo'
}

/** Render the project flow tab. */
export function ProjectFlow({ project, tasks, onNavigate }: { project: Project; tasks: Task[]; onNavigate: (tab: string) => void }): ReactNode {
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const snapshot = project.flow
  const byNode = useMemo(() => {
    const map = new Map<string, Task>()
    for (const task of tasks) {
      if (task.flowNodeId !== undefined) map.set(task.flowNodeId, task)
    }
    return map
  }, [tasks])

  if (snapshot === undefined) {
    return (
      <EmptyState
        title="这个项目没有使用业务流"
        description="新建项目时选择一个业务流，就会在这里看到可跟踪的流程图；旧项目保持原样。"
      />
    )
  }

  const nodes: Node<FlowNodeData>[] = snapshot.nodes.map(node => {
    const task = byNode.get(node.id)
    const status = nodeStatus(task, tasks)
    return {
      id: node.id,
      type: FLOW_NODE_TYPE,
      position: node.position,
      data: {
        title: node.title,
        brief: '',
        outputs: [],
        acceptance: [],
        approval: node.approval,
        outputCount: node.outputCount,
        acceptanceCount: node.acceptanceCount,
        status,
        editable: false,
        onRemove: () => {},
      },
    }
  })
  const edges: Edge[] = snapshot.edges.map((edge, index) => ({
    id: `pe_${index}`,
    source: edge.from,
    target: edge.to,
    animated: false,
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
  }))
  const done = snapshot.nodes.filter(node => nodeStatus(byNode.get(node.id), tasks) === 'done').length
  const current = snapshot.nodes.find(node => {
    const status = nodeStatus(byNode.get(node.id), tasks)
    return status === 'running' || status === 'review' || status === 'blocked'
  })
  const selectedTask = selected === undefined ? undefined : byNode.get(selected)

  return (
    <div className="ea-project-flow">
      <div className="ea-flow-summary">
        <div>
          <div className="ea-flow-summary-name">业务流：{snapshot.name}</div>
          <div className="ea-flow-summary-meta">{done}/{snapshot.nodes.length} 节点完成 · 当前：{current?.title ?? '等待开始'}</div>
        </div>
        <Badge tone="default">{Math.round((done / Math.max(1, snapshot.nodes.length)) * 100)}%</Badge>
      </div>
      <div className="ea-flow-canvas ea-flow-canvas-readonly">
        <ReactFlowProvider>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            minZoom={0.3}
            maxZoom={1.4}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable
            onNodeClick={(_event, node) => setSelected(node.id)}
            onPaneClick={() => setSelected(undefined)}
            proOptions={{ hideAttribution: true }}
          />
        </ReactFlowProvider>
      </div>
      {selectedTask !== undefined ? (
        <div className="ea-flow-task-card">
          <div className="ea-row-title">{selectedTask.title} <TaskStatusBadge status={selectedTask.status} /></div>
          <div className="ea-row-sub">{selectedTask.assigneeBotId !== undefined ? `执行：${selectedTask.assigneeBotId}` : '执行者待主 Bot 分配'}</div>
          <div className="ea-flow-task-actions">
            <button type="button" className="ea-btn ea-btn-sm" onClick={() => onNavigate('tasks')}>去任务页查看</button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
