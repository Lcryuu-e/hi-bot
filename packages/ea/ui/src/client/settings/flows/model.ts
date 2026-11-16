/**
 * Canvas <-> flow-document conversion and graph edits.
 *
 * React Flow nodes carry the flow node fields in their `data`, so the side
 * panel edits one source of truth; edges map one-to-one to flow edges.
 */
import { MarkerType, type Edge, type Node } from '@xyflow/react'
import { validateFlowGraph, type BusinessFlow, type FlowEdge, type FlowGraph, type FlowNode, type FlowOutput } from '@ea/shared'

/** Data carried by one canvas node. */
export interface FlowNodeData extends Omit<FlowNode, 'id' | 'position'> {
  /** Display: number of required document outputs. */
  outputCount: number
  /** Display: number of acceptance criteria. */
  acceptanceCount: number
  onRemove: () => void
  /** React Flow requires node data to be an indexable record. */
  [key: string]: unknown
}

/** Node type key used by the editor and the read-only project view. */
export const FLOW_NODE_TYPE = 'eaFlow'

/** @returns a fresh node id. */
export function nextNodeId(): string {
  return `fn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
}

/** @returns a fresh edge id. */
export function nextEdgeId(): string {
  return `fe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
}

/** @returns a fresh output id. */
export function nextOutputId(): string {
  return `fo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
}

/**
 * Build an empty node for the toolbar action.
 * @param index - 1-based ordinal used in the default title.
 * @param position - canvas position.
 * @returns the flow node.
 */
export function createEmptyNode(index: number, position: { x: number; y: number }): FlowNode {
  return {
    id: nextNodeId(),
    title: `节点 ${index}`,
    brief: '',
    outputs: [],
    acceptance: [],
    approval: false,
    position,
  }
}

/**
 * Project a stored flow into canvas nodes.
 * @param flow - stored flow.
 * @param onRemove - callback bound to the node's remove control.
 * @returns React Flow nodes.
 */
export function flowToCanvasNodes(flow: BusinessFlow, onRemove: (id: string) => void): Node<FlowNodeData>[] {
  return flow.graph.nodes.map(node => ({
    id: node.id,
    type: FLOW_NODE_TYPE,
    position: node.position,
    data: {
      title: node.title,
      brief: node.brief,
      outputs: node.outputs,
      acceptance: node.acceptance,
      approval: node.approval,
      outputCount: node.outputs.filter(output => output.required).length,
      acceptanceCount: node.acceptance.length,
      onRemove: () => onRemove(node.id),
    },
  }))
}

/**
 * Project stored edges into canvas edges.
 * @param flow - stored flow.
 * @returns React Flow edges.
 */
export function flowToCanvasEdges(flow: BusinessFlow): Edge[] {
  return flow.graph.edges.map(edge => ({
    id: edge.id,
    source: edge.from,
    target: edge.to,
    animated: false,
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
  }))
}

/**
 * Serialize the canvas back into a flow graph.
 * @param nodes - canvas nodes.
 * @param edges - canvas edges.
 * @param viewport - current canvas viewport.
 * @returns the stored graph.
 */
export function canvasToGraph(
  nodes: Array<Node<FlowNodeData>>,
  edges: Edge[],
  viewport?: { x: number; y: number; zoom: number },
): FlowGraph {
  const flowNodes: FlowNode[] = nodes.map(node => ({
    id: node.id,
    title: (node.data.title ?? '').trim(),
    brief: node.data.brief ?? '',
    outputs: node.data.outputs ?? [],
    acceptance: node.data.acceptance ?? [],
    approval: node.data.approval,
    position: { x: Math.round(node.position.x), y: Math.round(node.position.y) },
  }))
  const flowEdges: FlowEdge[] = edges.map(edge => ({ id: edge.id, from: edge.source, to: edge.target }))
  return { nodes: flowNodes, edges: flowEdges, ...(viewport === undefined ? {} : { viewport }) }
}

/**
 * Validate a candidate connection before adding it.
 * @param nodes - current nodes.
 * @param edges - current edges.
 * @param connection - attempted source/target pair.
 * @returns an error message, or undefined when the edge is legal.
 */
export function connectionError(
  nodes: Array<Node<FlowNodeData>>,
  edges: Edge[],
  connection: { source?: string | null; target?: string | null },
): string | undefined {
  const source = connection.source ?? ''
  const target = connection.target ?? ''
  if (source === '' || target === '') return '连线缺少端点'
  if (source === target) return '节点不能连向自己'
  if (edges.some(edge => edge.source === source && edge.target === target)) return '这两个节点已经连过了'
  const graph = canvasToGraph(nodes, [
    ...edges,
    { id: 'candidate', source, target } as Edge,
  ])
  const errors = validateFlowGraph(graph)
  if (errors.some(error => error.includes('循环'))) return '这条线会形成环，请换一条路径'
  return undefined
}

/**
 * Compose the document summary shown in the node card and project view.
 * @param outputs - node outputs.
 * @returns short labels.
 */
export function outputLabels(outputs: FlowOutput[]): string[] {
  return outputs.filter(output => output.required).map(output => output.title)
}
