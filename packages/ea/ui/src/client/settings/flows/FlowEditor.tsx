/**
 * Canvas editor for one business flow.
 *
 * Nodes are flow steps (title, brief, output documents, acceptance criteria,
 * approval flag); edges are task dependencies. The side panel edits the
 * selected node or the flow-level settings.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { validateFlowGraph, type BusinessFlow, type FlowOutput } from '@ea/shared'
import { flowsApi } from '../../api.ts'
import { Checkbox, Field, Select, TextArea, TextInput } from '../../components.tsx'
import { FlowNodeCard } from './FlowNodeCard.tsx'
import {
  FLOW_NODE_TYPE,
  canvasToGraph,
  connectionError,
  createEmptyNode,
  flowToCanvasEdges,
  flowToCanvasNodes,
  nextEdgeId,
  nextOutputId,
  type FlowNodeData,
} from './model.ts'

const nodeTypes = { [FLOW_NODE_TYPE]: FlowNodeCard as never }

const FORMATS = [
  { value: 'markdown', label: 'Markdown' },
  { value: 'docx', label: 'Word (docx)' },
  { value: 'xlsx', label: 'Excel (xlsx)' },
  { value: 'pptx', label: 'PPT (pptx)' },
  { value: 'pdf', label: 'PDF' },
  { value: 'text', label: '纯文本' },
]

/** Props of the canvas editor. */
export interface FlowEditorProps {
  flow: BusinessFlow
  onSaved: (flow: BusinessFlow) => void
  onBack: () => void
}

function linesToArray(text: string): string[] {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
}

function FlowEditorInner({ flow, onSaved, onBack }: FlowEditorProps): ReactNode {
  const rf = useReactFlow()
  const canvasRef = useRef<HTMLDivElement>(null)
  const [nodes, setNodes] = useState<Node<FlowNodeData>[]>([])
  const [edges, setEdges] = useState<Edge[]>([])
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined)
  const [name, setName] = useState(flow.name)
  const [description, setDescription] = useState(flow.description)
  const [enabled, setEnabled] = useState(flow.enabled)
  const [ontologyDomain, setOntologyDomain] = useState(flow.ontologyDomain)
  const [goal, setGoal] = useState(flow.project.goal)
  const [scope, setScope] = useState(flow.project.scope)
  const [criteria, setCriteria] = useState(flow.project.successCriteria.join('\n'))
  const [docPolicy, setDocPolicy] = useState(flow.docPolicy)
  const [version, setVersion] = useState(flow.version)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const [message, setMessage] = useState<string | undefined>(undefined)
  const loadedFlowId = useRef<string | undefined>(undefined)

  // The editor covers the settings dialog, so its Escape must not close the
  // dialog underneath.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      onBack()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onBack])

  const removeNode = useCallback((id: string) => {
    setNodes(current => current.filter(node => node.id !== id))
    setEdges(current => current.filter(edge => edge.source !== id && edge.target !== id))
    setSelectedId(current => (current === id ? undefined : current))
  }, [])

  useEffect(() => {
    // A save returns a new flow object with the same id: keep the local editor
    // state (and its "已保存" message) when only the version changed.
    if (loadedFlowId.current === flow.id) return
    loadedFlowId.current = flow.id
    setName(flow.name)
    setDescription(flow.description)
    setEnabled(flow.enabled)
    setOntologyDomain(flow.ontologyDomain)
    setGoal(flow.project.goal)
    setScope(flow.project.scope)
    setCriteria(flow.project.successCriteria.join('\n'))
    setDocPolicy(flow.docPolicy)
    setVersion(flow.version)
    setSelectedId(undefined)
    setNodes(flowToCanvasNodes(flow, removeNode))
    setEdges(flowToCanvasEdges(flow))
    setError(undefined)
    setMessage(undefined)
  }, [flow, removeNode])

  const selected = nodes.find(node => node.id === selectedId)

  const updateNode = (id: string, patch: Partial<FlowNodeData>): void => {
    setNodes(current => current.map(node => {
      if (node.id !== id) return node
      const data = { ...node.data, ...patch }
      return {
        ...node,
        data: {
          ...data,
          outputCount: (data.outputs ?? []).filter(output => output.required).length,
          acceptanceCount: (data.acceptance ?? []).length,
        },
      }
    }))
  }

  const onNodesChange = (changes: NodeChange<Node<FlowNodeData>>[]): void => { setNodes(current => applyNodeChanges(changes, current)) }
  const onEdgesChange = (changes: EdgeChange<Edge>[]): void => { setEdges(current => applyEdgeChanges(changes, current)) }
  const onConnect = (connection: Connection): void => {
    const problem = connectionError(nodes, edges, connection)
    if (problem !== undefined) {
      setError(problem)
      return
    }
    setError(undefined)
    setEdges(current => addEdge({ ...connection, id: nextEdgeId() }, current))
  }

  const addNode = (): void => {
    const rect = canvasRef.current?.getBoundingClientRect()
    const center = rect === undefined
      ? { x: 120, y: 80 }
      : rf.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
    const node = createEmptyNode(nodes.length + 1, { x: Math.round(center.x) - 80, y: Math.round(center.y) - 40 })
    setNodes(current => [...current, ...flowToCanvasNodes({ ...flow, graph: { nodes: [node], edges: [] } }, removeNode)])
    setSelectedId(node.id)
  }

  const graph = useMemo(() => canvasToGraph(nodes, edges), [nodes, edges])
  const graphErrors = useMemo(() => validateFlowGraph(graph), [graph])

  const save = (): void => {
    if (busy) return
    if (name.trim() === '') {
      setError('业务流名称必填')
      return
    }
    if (graphErrors.length > 0) {
      setError(`流程还有问题：${graphErrors.join('；')}`)
      return
    }
    setBusy(true)
    setError(undefined)
    setMessage(undefined)
    void flowsApi.update(flow.id, {
      name: name.trim(),
      description: description.trim(),
      enabled,
      ontologyDomain: ontologyDomain.trim() || 'project-delivery',
      project: { goal: goal.trim(), scope: scope.trim(), successCriteria: linesToArray(criteria) },
      docPolicy: docPolicy.trim(),
      graph: canvasToGraph(nodes, edges, rf.getViewport()),
      version,
    }).then((saved) => {
      setVersion(saved.version)
      setMessage('已保存')
      onSaved(saved)
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => setBusy(false))
  }

  return createPortal((
    <div className="ea-flow-editor ea-flow-overlay">
      <div className="ea-flow-toolbar">
        <button type="button" className="ea-btn" onClick={onBack}>← 返回列表</button>
        <span className="ea-flow-toolbar-title">{name.trim() || '未命名业务流'}</span>
        <span className="ea-flow-toolbar-meta">v{version} · {nodes.length} 节点 · {edges.length} 箭头</span>
        <span className="ea-flow-toolbar-spacer" />
        <button type="button" className="ea-btn" onClick={addNode}>＋ 节点</button>
        <button type="button" className="ea-btn" onClick={() => { void rf.fitView({ padding: 0.2 }) }}>适应画布</button>
        <button type="button" className="ea-btn" disabled={selected === undefined} onClick={() => { if (selected !== undefined) removeNode(selected.id) }}>删除节点</button>
        <button type="button" className="ea-btn ea-btn-primary" onClick={save} disabled={busy}>{busy ? '保存中…' : '保存流程'}</button>
      </div>

      {error !== undefined ? <div className="ea-banner ea-banner-danger">{error}</div> : null}
      {message !== undefined ? <div className="ea-banner ea-banner-ok">{message}</div> : null}
      {graphErrors.length > 0 ? <div className="ea-flow-hint">待修正：{graphErrors.join('；')}</div> : null}

      <div className="ea-flow-body">
        <div className="ea-flow-canvas" ref={canvasRef}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_event, node) => setSelectedId(node.id)}
            onPaneClick={() => setSelectedId(undefined)}
            fitView
            minZoom={0.25}
            maxZoom={1.6}
            deleteKeyCode={['Backspace', 'Delete']}
            proOptions={{ hideAttribution: true }}
          />
        </div>

        <aside className="ea-flow-panel">
          {selected === undefined ? (
            <div className="ea-form">
              <h3 className="ea-flow-panel-title">业务流设置</h3>
              <Field label="名称" required><TextInput value={name} onChange={setName} /></Field>
              <Field label="说明"><TextArea value={description} onChange={setDescription} rows={3} /></Field>
              <Checkbox checked={enabled} onChange={setEnabled} label="启用（新项目可选）" />
              <Field label="默认本体域"><TextInput value={ontologyDomain} onChange={setOntologyDomain} /></Field>
              <Field label="项目默认目标" hint="建项目时预填，可修改"><TextArea value={goal} onChange={setGoal} rows={2} /></Field>
              <Field label="项目默认范围"><TextArea value={scope} onChange={setScope} rows={2} /></Field>
              <Field label="成功标准（每行一条）"><TextArea value={criteria} onChange={setCriteria} rows={3} /></Field>
              <Field label="文档通用规范" hint="对所有节点生效，例如命名、格式、存放目录"><TextArea value={docPolicy} onChange={setDocPolicy} rows={4} /></Field>
            </div>
          ) : (
            <div className="ea-form">
              <h3 className="ea-flow-panel-title">节点设置</h3>
              <Field label="标题" required><TextInput value={selected.data.title} onChange={value => updateNode(selected.id, { title: value })} /></Field>
              <Field label="这一步做什么" hint="会写进任务书"><TextArea value={selected.data.brief} onChange={value => updateNode(selected.id, { brief: value })} rows={4} /></Field>
              <Field label="验收标准（每行一条）"><TextArea value={selected.data.acceptance.join('\n')} onChange={value => updateNode(selected.id, { acceptance: linesToArray(value) })} rows={4} /></Field>
              <Checkbox checked={selected.data.approval} onChange={value => updateNode(selected.id, { approval: value })} label="完成时需要人工审批" />
              <div className="ea-flow-outputs-head">
                <span>输出文档（{selected.data.outputs.length}）</span>
                <button type="button" className="ea-btn ea-btn-sm" onClick={() => updateNode(selected.id, { outputs: [...selected.data.outputs, newOutput()] })}>＋ 文档</button>
              </div>
              {selected.data.outputs.map((output, index) => (
                <div className="ea-flow-output" key={output.id}>
                  <div className="ea-flow-output-row">
                    <TextInput value={output.title} onChange={value => updateNode(selected.id, { outputs: replaceOutput(selected.data.outputs, index, { title: value }) })} placeholder="文档名称" />
                    <button type="button" className="ea-icon-btn" aria-label="删除文档" onClick={() => updateNode(selected.id, { outputs: selected.data.outputs.filter((_item, position) => position !== index) })}>×</button>
                  </div>
                  <div className="ea-flow-output-row ea-flow-output-meta">
                    <Select value={output.format} onChange={value => updateNode(selected.id, { outputs: replaceOutput(selected.data.outputs, index, { format: value }) })} options={FORMATS} />
                    <Checkbox checked={output.required} onChange={value => updateNode(selected.id, { outputs: replaceOutput(selected.data.outputs, index, { required: value }) })} label="必须交付" />
                  </div>
                  <TextArea value={output.spec} onChange={value => updateNode(selected.id, { outputs: replaceOutput(selected.data.outputs, index, { spec: value }) })} rows={2} placeholder="结构/内容要求" />
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  ), document.body)
}

function newOutput(): FlowOutput {
  return { id: nextOutputId(), title: '新文档', format: 'markdown', required: true, spec: '' }
}

function replaceOutput(outputs: FlowOutput[], index: number, patch: Partial<FlowOutput>): FlowOutput[] {
  return outputs.map((output, position) => (position === index ? { ...output, ...patch } : output))
}

/** Render the editor with the React Flow provider. */
export function FlowEditor(props: FlowEditorProps): ReactNode {
  return (
    <ReactFlowProvider>
      <FlowEditorInner {...props} />
    </ReactFlowProvider>
  )
}
