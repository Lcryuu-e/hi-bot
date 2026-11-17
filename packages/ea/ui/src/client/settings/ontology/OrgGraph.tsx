/**
 * Organization graph: departments and employees rendered as a relationship
 * chart, with quick-add forms and a downloadable import template.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { OntologyInstanceImportRecord } from '@ea/shared'
import { ontologyApi } from '../../api.ts'
import { Badge, Checkbox, EmptyState, Field, Modal, Select, TextArea, TextInput } from '../../components.tsx'
import { downloadJson, invalidate, useApiData } from '../../data.ts'

interface InstanceRow {
  id?: string
  type?: string
  data?: Record<string, unknown>
  [key: string]: unknown
}

interface OrgNodeData {
  kind: 'department' | 'employee'
  title: string
  subtitle: string
  duty?: string
  meta?: string
  [key: string]: unknown
}

const NODE_TYPES = {
  orgDept: OrgNodeCard,
  orgEmployee: OrgNodeCard,
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/**
 * Instance views flatten object properties onto the row; imported/raw records
 * keep them under `data`. Read either form.
 */
function prop(row: InstanceRow, key: string): string {
  const direct = row[key]
  if (typeof direct === 'string') return direct
  const data = row.data
  return data !== undefined && typeof data[key] === 'string' ? data[key] as string : ''
}

function employeeDepth(employee: InstanceRow, employees: InstanceRow[]): number {
  let depth = 0
  let current = employee
  const seen = new Set<string>()
  for (;;) {
    const manager = prop(current, 'managerId')
    if (manager === '' || seen.has(manager)) return depth
    seen.add(manager)
    const parent = employees.find(item => item.id === manager)
    if (parent === undefined) return depth
    depth += 1
    current = parent
  }
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
}

/** One department or employee card. */
function OrgNodeCard({ data }: { data: OrgNodeData }): ReactNode {
  return (
    <div className={`ea-org-node ea-org-node-${data.kind}`}>
      <Handle id="in" type="target" position={Position.Left} className="ea-org-handle" isConnectable={false} />
      <Handle id="report-in" type="target" position={Position.Top} className="ea-org-handle" isConnectable={false} />
      <span className="ea-org-node-title">{data.title}</span>
      <span className="ea-org-node-sub">{data.subtitle}</span>
      {data.duty !== undefined && data.duty !== '' ? <span className="ea-org-node-duty">{data.duty}</span> : null}
      {data.meta !== undefined ? <span className="ea-org-node-meta">{data.meta}</span> : null}
      <Handle id="out" type="source" position={Position.Right} className="ea-org-handle" isConnectable={false} />
      <Handle id="report-out" type="source" position={Position.Bottom} className="ea-org-handle" isConnectable={false} />
    </div>
  )
}

function buildGraph(teams: InstanceRow[], employees: InstanceRow[]): { nodes: Node<OrgNodeData>[]; edges: Edge[] } {
  const teamIds = new Set(teams.map(team => String(team.id)))
  const employeesByDept = new Map<string, InstanceRow[]>()
  const unassigned: InstanceRow[] = []
  for (const employee of employees) {
    const dept = prop(employee, 'teamId')
    if (dept !== '' && teamIds.has(dept)) {
      const list = employeesByDept.get(dept) ?? []
      list.push(employee)
      employeesByDept.set(dept, list)
    } else {
      unassigned.push(employee)
    }
  }
  for (const list of employeesByDept.values()) {
    list.sort((a, b) => employeeDepth(a, employees) - employeeDepth(b, employees) || prop(a, 'name').localeCompare(prop(b, 'name')))
  }

  const ROW = 92
  const deptTop = new Map<string, number>()
  let cursor = 0
  for (const team of teams) {
    const deptId = String(team.id)
    const list = employeesByDept.get(deptId) ?? []
    deptTop.set(deptId, cursor)
    cursor += Math.max(ROW * 1.5, list.length * ROW) + 36
  }
  const unassignedTop = unassigned.length > 0 ? cursor : 0

  const nodes: Node<OrgNodeData>[] = []
  const edges: Edge[] = []
  for (const team of teams) {
    const deptId = String(team.id)
    nodes.push({
      id: `dept:${deptId}`,
      type: 'orgDept',
      position: { x: 40, y: deptTop.get(deptId) ?? 0 },
      data: {
        kind: 'department',
        title: prop(team, 'name') || deptId,
        subtitle: '部门',
        meta: `${prop(team, 'focus') || '未填写职责'} · ${(employeesByDept.get(deptId) ?? []).length} 人`,
      },
    })
  }
  for (const team of teams) {
    const deptId = String(team.id)
    const list = employeesByDept.get(deptId) ?? []
    list.forEach((employee, index) => {
      const id = String(employee.id)
      const manager = prop(employee, 'managerId')
      nodes.push({
        id: `emp:${id}`,
        type: 'orgEmployee',
        position: { x: 360, y: (deptTop.get(deptId) ?? 0) + index * ROW },
        data: {
          kind: 'employee',
          title: prop(employee, 'name') || id,
          subtitle: prop(employee, 'title') || '员工',
          duty: prop(employee, 'responsibilities'),
          meta: manager === '' ? '未设置上级' : `上级：${prop(employees.find(item => item.id === manager) ?? {}, 'name') || manager}`,
        },
      })
      edges.push({
        id: `member:${deptId}:${id}`,
        source: `dept:${deptId}`,
        target: `emp:${id}`,
        sourceHandle: 'out',
        targetHandle: 'in',
        type: 'smoothstep',
        style: { stroke: 'rgba(127,137,150,0.7)', strokeWidth: 1.4 },
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
      })
      if (manager !== '' && employees.some(item => item.id === manager)) {
        edges.push({
          id: `report:${id}:${manager}`,
          source: `emp:${id}`,
          target: `emp:${manager}`,
          sourceHandle: 'report-out',
          targetHandle: 'report-in',
          type: 'smoothstep',
          style: { stroke: 'rgba(242,166,59,0.75)', strokeWidth: 1.2, strokeDasharray: '4 3' },
          markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12 },
        })
      }
    })
  }
  unassigned.forEach((employee, index) => {
    const id = String(employee.id)
    nodes.push({
      id: `emp:${id}`,
      type: 'orgEmployee',
      position: { x: 360, y: unassignedTop + index * ROW },
      data: {
        kind: 'employee',
        title: prop(employee, 'name') || id,
        subtitle: prop(employee, 'title') || '员工',
        duty: prop(employee, 'responsibilities'),
        meta: '未归属部门',
      },
    })
  })
  return { nodes, edges }
}

/** Render the org chart and its quick-add actions. */
export function OrgGraph({ domain }: { domain: string }): ReactNode {
  const teams = useApiData<InstanceRow[]>(
    `ontology:instances:${domain}:Team`,
    () => ontologyApi.instances(domain, { type: 'Team', limit: 200 }) as Promise<InstanceRow[]>,
    { cacheMs: 4_000 },
  )
  const employees = useApiData<InstanceRow[]>(
    `ontology:instances:${domain}:Employee`,
    () => ontologyApi.instances(domain, { type: 'Employee', limit: 500 }) as Promise<InstanceRow[]>,
    { cacheMs: 4_000 },
  )
  const [mode, setMode] = useState<'department' | 'employee' | undefined>(undefined)
  const [editingDept, setEditingDept] = useState<InstanceRow | undefined>(undefined)
  const [editingEmployee, setEditingEmployee] = useState<InstanceRow | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const [message, setMessage] = useState<string | undefined>(undefined)

  const teamRows = teams.data ?? []
  const employeeRows = employees.data ?? []
  const graph = useMemo(() => buildGraph(teamRows, employeeRows), [teamRows, employeeRows])

  const importOne = (record: OntologyInstanceImportRecord): void => {
    setBusy(true)
    setError(undefined)
    setMessage(undefined)
    void ontologyApi.importInstances(domain, [record]).then((result) => {
      if (result.errors.length > 0) setError(result.errors.join('；'))
      else setMessage('已保存到本体')
      invalidate(new RegExp(`^ontology:instances:${domain}:`))
      teams.refresh()
      employees.refresh()
      setMode(undefined)
      setEditingDept(undefined)
      setEditingEmployee(undefined)
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(false))
  }

  const downloadTemplate = (): void => {
    downloadJson('org-template.json', [
      { type: 'Team', id: 'dept_delivery', data: { name: '交付部', focus: '项目交付', parentId: '' } },
      { type: 'Team', id: 'dept_growth', data: { name: '增长部', focus: '客户经营', parentId: 'dept_delivery' } },
      { type: 'Employee', id: 'emp_lead', data: { name: '张三', title: '交付总监', responsibilities: '交付体系与重大项目把控', email: '', teamId: 'dept_delivery', status: 'active' } },
      { type: 'Employee', id: 'emp_pm', data: { name: '李四', title: '项目经理', responsibilities: '项目计划、里程碑与风险', email: '', teamId: 'dept_delivery', managerId: 'emp_lead', status: 'active' } },
      { type: 'Employee', id: 'emp_owner', data: { name: '王五', title: '客户负责人', responsibilities: '客户关系与商机拓展', email: '', teamId: 'dept_growth', managerId: 'emp_lead', status: 'active' } },
    ])
  }

  if (teams.loading && teamRows.length === 0 && employees.loading && employeeRows.length === 0) {
    return <p className="ea-muted">读取组织数据…</p>
  }

  return (
    <div className="ea-org">
      <div className="ea-org-head">
        <div>
          <div className="ea-row-title">组织架构 <Badge tone="default">{teamRows.length} 部门 · {employeeRows.length} 员工</Badge></div>
          <p className="ea-role">部门与员工的归属、汇报关系。点击节点可编辑；先添加部门，再添加员工并选择上级。</p>
        </div>
        <div className="ea-org-actions">
          <button type="button" className="ea-btn" onClick={() => setMode('department')}>＋ 部门</button>
          <button type="button" className="ea-btn" onClick={() => setMode('employee')}>＋ 员工</button>
          <button type="button" className="ea-btn" onClick={downloadTemplate}>下载导入模板</button>
        </div>
      </div>
      {graph.nodes.length === 0 ? (
        <EmptyState title="还没有部门与员工" description="先添加一个部门，再添加员工并选择所属部门。" />
      ) : (
        <div className="ea-org-canvas">
          <ReactFlowProvider>
            <ReactFlow
              nodes={graph.nodes}
              edges={graph.edges}
              nodeTypes={NODE_TYPES as never}
              fitView
              minZoom={0.3}
              maxZoom={1.4}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              onNodeClick={(_event, node) => {
                const separator = node.id.indexOf(':')
                const id = node.id.slice(separator + 1)
                if (node.id.startsWith('dept:')) setEditingDept(teamRows.find(team => String(team.id) === id))
                else setEditingEmployee(employeeRows.find(employee => String(employee.id) === id))
              }}
              proOptions={{ hideAttribution: true }}
            />
          </ReactFlowProvider>
        </div>
      )}
      {error !== undefined ? <p className="ea-error">{error}</p> : null}
      {message !== undefined ? <p className="ea-muted">{message}</p> : null}

      <DepartmentDialog
        key={`dept:${editingDept === undefined ? 'new' : String(editingDept.id)}`}
        open={mode === 'department' || editingDept !== undefined}
        initial={editingDept}
        busy={busy}
        teams={teamRows}
        employees={employeeRows}
        onClose={() => { setMode(undefined); setEditingDept(undefined) }}
        onSave={(record) => importOne(record)}
      />
      <EmployeeDialog
        key={`emp:${editingEmployee === undefined ? 'new' : String(editingEmployee.id)}`}
        open={mode === 'employee' || editingEmployee !== undefined}
        initial={editingEmployee}
        busy={busy}
        teams={teamRows}
        employees={employeeRows}
        onClose={() => { setMode(undefined); setEditingEmployee(undefined) }}
        onSave={(record) => importOne(record)}
      />
    </div>
  )
}

function DepartmentDialog({ open, initial, busy, teams, employees, onClose, onSave }: {
  open: boolean
  initial?: InstanceRow
  busy: boolean
  teams: InstanceRow[]
  employees: InstanceRow[]
  onClose: () => void
  onSave: (record: OntologyInstanceImportRecord) => void
}): ReactNode {
  const editing = initial !== undefined
  const [name, setName] = useState(prop(initial ?? {}, 'name'))
  const [parentId, setParentId] = useState(prop(initial ?? {}, 'parentId'))
  const [leadId, setLeadId] = useState(prop(initial ?? {}, 'leadId'))
  const [focus, setFocus] = useState(prop(initial ?? {}, 'focus'))

  const submit = (): void => {
    if (name.trim() === '') return
    onSave({
      type: 'Team',
      id: editing ? String(initial.id) : makeId('dept'),
      data: {
        name: name.trim(),
        // Empty refs become null so clearing a select on edit removes the link.
        parentId: parentId === '' ? null : parentId,
        leadId: leadId === '' ? null : leadId,
        focus: focus.trim(),
      },
    })
  }

  return (
    <Modal open={open} title={editing ? '编辑部门' : '新建部门'} onClose={onClose} width={480}
      footer={(<div className="ea-control-actions"><button className="ea-btn" onClick={onClose} disabled={busy}>取消</button><button className="ea-btn ea-btn-primary" onClick={submit} disabled={busy || name.trim() === ''}>{busy ? '保存中…' : editing ? '保存修改' : '保存部门'}</button></div>)}>
      <div className="ea-form">
        <Field label="部门名称" required><TextInput value={name} onChange={setName} placeholder="例如：交付部" /></Field>
        <Field label="上级部门"><Select value={parentId} onChange={setParentId} options={[{ value: '', label: '无（顶级部门）' }, ...teams.filter(team => String(team.id) !== String(initial?.id ?? '')).map(team => ({ value: String(team.id), label: prop(team, 'name') || String(team.id) }))]} /></Field>
        <Field label="部门负责人"><Select value={leadId} onChange={setLeadId} options={[{ value: '', label: '暂不指定' }, ...employees.map(employee => ({ value: String(employee.id), label: prop(employee, 'name') || String(employee.id) }))]} /></Field>
        <Field label="职责范围"><TextArea value={focus} onChange={setFocus} rows={2} placeholder="例如：项目交付与方法论" /></Field>
      </div>
    </Modal>
  )
}

function EmployeeDialog({ open, initial, busy, teams, employees, onClose, onSave }: {
  open: boolean
  initial?: InstanceRow
  busy: boolean
  teams: InstanceRow[]
  employees: InstanceRow[]
  onClose: () => void
  onSave: (record: OntologyInstanceImportRecord) => void
}): ReactNode {
  const editing = initial !== undefined
  const [name, setName] = useState(prop(initial ?? {}, 'name'))
  const [title, setTitle] = useState(prop(initial ?? {}, 'title'))
  const [responsibilities, setResponsibilities] = useState(prop(initial ?? {}, 'responsibilities'))
  const [email, setEmail] = useState(prop(initial ?? {}, 'email'))
  const [teamId, setTeamId] = useState(prop(initial ?? {}, 'teamId'))
  const [managerId, setManagerId] = useState(prop(initial ?? {}, 'managerId'))
  const [active, setActive] = useState(prop(initial ?? {}, 'status') !== 'left')

  const submit = (): void => {
    if (name.trim() === '') return
    onSave({
      type: 'Employee',
      id: editing ? String(initial.id) : makeId('emp'),
      data: {
        name: name.trim(),
        title: title.trim(),
        responsibilities: responsibilities.trim(),
        email: email.trim(),
        teamId: teamId === '' ? null : teamId,
        managerId: managerId === '' ? null : managerId,
        status: active ? 'active' : 'left',
      },
    })
  }

  return (
    <Modal open={open} title={editing ? '编辑员工' : '新建员工'} onClose={onClose} width={480}
      footer={(<div className="ea-control-actions"><button className="ea-btn" onClick={onClose} disabled={busy}>取消</button><button className="ea-btn ea-btn-primary" onClick={submit} disabled={busy || name.trim() === ''}>{busy ? '保存中…' : editing ? '保存修改' : '保存员工'}</button></div>)}>
      <div className="ea-form">
        <Field label="姓名" required><TextInput value={name} onChange={setName} placeholder="例如：张三" /></Field>
        <div className="ea-form-grid">
          <Field label="职位"><TextInput value={title} onChange={setTitle} placeholder="例如：项目经理" /></Field>
          <Field label="邮箱"><TextInput value={email} onChange={setEmail} placeholder="name@example.com" /></Field>
        </div>
        <Field label="岗位职责" hint="写清负责什么、能接什么任务；主 Bot 只会在需要分派/人员管理时读取。"><TextArea value={responsibilities} onChange={setResponsibilities} rows={3} placeholder="例如：项目计划、里程碑与风险，客户日常沟通" /></Field>
        <Field label="所属部门"><Select value={teamId} onChange={setTeamId} options={[{ value: '', label: '暂不归属' }, ...teams.map(team => ({ value: String(team.id), label: prop(team, 'name') || String(team.id) }))]} /></Field>
        <Field label="直属上级"><Select value={managerId} onChange={setManagerId} options={[{ value: '', label: '无' }, ...employees.filter(employee => String(employee.id) !== String(initial?.id ?? '')).map(employee => ({ value: String(employee.id), label: prop(employee, 'name') || String(employee.id) }))]} /></Field>
        <Checkbox checked={active} onChange={setActive} label="在职" />
      </div>
    </Modal>
  )
}
