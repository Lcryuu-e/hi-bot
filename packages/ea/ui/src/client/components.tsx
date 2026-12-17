/** Shared UI primitives. All class names use the `ea-` prefix and the DSH theme variables. */
import {
  Component,
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type ErrorInfo,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { errorText } from './api.ts'
import { formatDateTime, relativeTime, useHostHealth } from './data.ts'
import {
  AlertIcon,
  ChevronLeftIcon,
  CloseIcon,
  SearchIcon,
} from './icons.ts'

/* ------------------------------------------------------------------ */
/* error boundary                                                      */
/* ------------------------------------------------------------------ */

interface BoundaryState {
  error?: Error
}

export class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, BoundaryState> {
  override state: BoundaryState = {}

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ea-ui] 页面渲染失败', error, info.componentStack)
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="ea-page">
          <div className="ea-empty">
            <h2 className="ea-empty-title">页面渲染失败{this.props.label ? `：${this.props.label}` : ''}</h2>
            <p className="ea-error">{this.state.error.message}</p>
            <p style={{ marginTop: 8 }}>刷新页面可恢复；若持续出现请把这段错误发给产品工程。</p>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

/* ------------------------------------------------------------------ */
/* layout                                                              */
/* ------------------------------------------------------------------ */

export function Page({ children, className }: { children: ReactNode; className?: string }): ReactNode {
  return <div className={`ea-page${className ? ` ${className}` : ''}`}>{children}</div>
}

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
  badges,
  afterTitle,
}: {
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  back?: { label: string; onClick: () => void }
  badges?: ReactNode
  afterTitle?: ReactNode
}): ReactNode {
  return (
    <header className="ea-header">
      <div className="ea-header-main">
        {back ? (
          <button className="ea-back" onClick={back.onClick}>
            <ChevronLeftIcon size={14} /> {back.label}
          </button>
        ) : null}
        <div className="ea-title-row">
          <h1 className="ea-title">{title}</h1>
          {badges}
        </div>
        {subtitle ? <p className="ea-subtitle">{subtitle}</p> : null}
        {afterTitle}
      </div>
      {actions ? <div className="ea-actions">{actions}</div> : null}
    </header>
  )
}

export function SectionTitle({ children, extra }: { children: ReactNode; extra?: ReactNode }): ReactNode {
  return (
    <div className="ea-section-head">
      <h2 className="ea-section-title">{children}</h2>
      {extra ? <div className="ea-section-extra">{extra}</div> : null}
    </div>
  )
}

export function Card({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }): ReactNode {
  return (
    <section className={`ea-card${className ? ` ${className}` : ''}`} style={style}>
      {children}
    </section>
  )
}

export function Section({ children, title, extra, className }: { children: ReactNode; title?: ReactNode; extra?: ReactNode; className?: string }): ReactNode {
  return (
    <section className={`ea-section${className ? ` ${className}` : ''}`}>
      {title ? <SectionTitle extra={extra}>{title}</SectionTitle> : null}
      {children}
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* health pill                                                         */
/* ------------------------------------------------------------------ */

export function HealthPill(): ReactNode {
  const { health, error, loading } = useHostHealth()
  if (loading) {
    return (
      <span className="ea-pill">
        <span className="ea-dot ea-dot-warn" /> 连接中
      </span>
    )
  }
  if (error && !health) {
    return (
      <span className="ea-pill ea-pill-danger" title={error}>
        <span className="ea-dot ea-dot-err" /> Host 未连接
      </span>
    )
  }
  return (
    <span className="ea-pill ea-pill-ok" title={health ? `${health.service} ${health.version} · ${health.startedAt}` : undefined}>
      <span className="ea-dot ea-dot-ok" /> Host 在线
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* badges                                                              */
/* ------------------------------------------------------------------ */

export type BadgeTone = 'default' | 'ok' | 'warn' | 'danger' | 'info' | 'purple' | 'muted' | 'accent'

export function Badge({ children, tone = 'default', title }: { children: ReactNode; tone?: BadgeTone; title?: string }): ReactNode {
  return (
    <span className={`ea-badge ea-badge-${tone}`} title={title}>
      {children}
    </span>
  )
}

const TASK_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  todo: { label: '待办', tone: 'muted' },
  ready: { label: '就绪', tone: 'info' },
  running: { label: '进行中', tone: 'accent' },
  planning: { label: '制定计划', tone: 'info' },
  waiting_input: { label: '等待输入', tone: 'warn' },
  review: { label: '待验收', tone: 'purple' },
  done: { label: '已完成', tone: 'ok' },
  failed: { label: '失败', tone: 'danger' },
  cancelled: { label: '已取消', tone: 'muted' },
}

const PROJECT_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  planning: { label: '规划中', tone: 'info' },
  active: { label: '进行中', tone: 'ok' },
  paused: { label: '已暂停', tone: 'warn' },
  completed: { label: '已完成', tone: 'ok' },
  archived: { label: '已归档', tone: 'muted' },
}

const APPROVAL_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  pending: { label: '待审批', tone: 'warn' },
  approved: { label: '已批准', tone: 'ok' },
  rejected: { label: '已拒绝', tone: 'danger' },
  expired: { label: '已过期', tone: 'muted' },
}

const RISK: Record<string, { label: string; tone: BadgeTone }> = {
  low: { label: '低风险', tone: 'ok' },
  medium: { label: '中风险', tone: 'warn' },
  high: { label: '高风险', tone: 'danger' },
  critical: { label: '极高风险', tone: 'danger' },
}

const FEEDBACK_KIND: Record<string, { label: string; tone: BadgeTone }> = {
  progress: { label: '进展', tone: 'info' },
  blocker: { label: '阻塞', tone: 'danger' },
  delivery: { label: '交付', tone: 'ok' },
  review_request: { label: '验收请求', tone: 'purple' },
  handoff: { label: '交接', tone: 'default' },
  peer_review: { label: '互审', tone: 'default' },
}

const FEEDBACK_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  new: { label: '新反馈', tone: 'warn' },
  seen: { label: '已读', tone: 'info' },
  handled: { label: '已处理', tone: 'ok' },
  closed: { label: '已关闭', tone: 'muted' },
}

const RECEIPT: Record<string, { label: string; tone: BadgeTone }> = {
  queued: { label: '排队中', tone: 'muted' },
  delivered: { label: '已投递', tone: 'info' },
  handled: { label: '已处理', tone: 'ok' },
  failed: { label: '投递失败', tone: 'danger' },
}

const TRIGGER_TYPE: Record<string, { label: string; tone: BadgeTone }> = {
  cron: { label: '定时', tone: 'info' },
  event: { label: '事件', tone: 'purple' },
  webhook: { label: 'Webhook', tone: 'default' },
  manual: { label: '手动', tone: 'muted' },
}

const MEMORY_KIND: Record<string, { label: string; tone: BadgeTone }> = {
  fact: { label: '事实', tone: 'info' },
  decision: { label: '决策', tone: 'purple' },
  artifact: { label: '产物', tone: 'ok' },
  handoff: { label: '交接', tone: 'warn' },
  status: { label: '状态', tone: 'default' },
}

const BOT_KIND: Record<string, { label: string; tone: BadgeTone }> = {
  lead: { label: '主 Bot', tone: 'accent' },
  worker: { label: '工作 Bot', tone: 'default' },
}

const APPROVAL_POLICY: Record<string, { label: string; tone: BadgeTone }> = {
  inherit: { label: '继承策略', tone: 'default' },
  strict: { label: '严格审批', tone: 'warn' },
  auto: { label: '自动通过', tone: 'ok' },
}

function lookup(map: Record<string, { label: string; tone: BadgeTone }>, value: string | undefined, fallback = '—'): { label: string; tone: BadgeTone } {
  if (!value) return { label: fallback, tone: 'muted' }
  return map[value] ?? { label: value, tone: 'default' }
}

export function TaskStatusBadge({ status }: { status?: string }): ReactNode {
  const value = lookup(TASK_STATUS, status)
  return <Badge tone={value.tone}>{value.label}</Badge>
}

export function ProjectStatusBadge({ status }: { status?: string }): ReactNode {
  const value = lookup(PROJECT_STATUS, status)
  return <Badge tone={value.tone}>{value.label}</Badge>
}

export function ApprovalStatusBadge({ status }: { status?: string }): ReactNode {
  const value = lookup(APPROVAL_STATUS, status)
  return <Badge tone={value.tone}>{value.label}</Badge>
}

export function RiskBadge({ risk }: { risk?: string }): ReactNode {
  const value = lookup(RISK, risk)
  return <Badge tone={value.tone}>{value.label}</Badge>
}

export function FeedbackKindBadge({ kind }: { kind?: string }): ReactNode {
  const value = lookup(FEEDBACK_KIND, kind)
  return <Badge tone={value.tone}>{value.label}</Badge>
}

export function FeedbackStatusBadge({ status }: { status?: string }): ReactNode {
  const value = lookup(FEEDBACK_STATUS, status)
  return <Badge tone={value.tone}>{value.label}</Badge>
}

export function ReceiptBadge({ status, title }: { status?: string; title?: string }): ReactNode {
  const value = lookup(RECEIPT, status)
  return (
    <span className={`ea-receipt ea-receipt-${status ?? 'queued'}`} title={title}>
      {value.label}
    </span>
  )
}

export function TriggerTypeBadge({ type }: { type?: string }): ReactNode {
  const value = lookup(TRIGGER_TYPE, type)
  return <Badge tone={value.tone}>{value.label}</Badge>
}

export function MemoryKindBadge({ kind }: { kind?: string }): ReactNode {
  const value = lookup(MEMORY_KIND, kind)
  return <Badge tone={value.tone}>{value.label}</Badge>
}

export function BotKindBadge({ kind }: { kind?: string }): ReactNode {
  const value = lookup(BOT_KIND, kind)
  return <Badge tone={value.tone}>{value.label}</Badge>
}

export function ApprovalPolicyBadge({ policy }: { policy?: string }): ReactNode {
  const value = lookup(APPROVAL_POLICY, policy)
  return <Badge tone={value.tone}>{value.label}</Badge>
}

/* ------------------------------------------------------------------ */
/* avatar                                                              */
/* ------------------------------------------------------------------ */

const AVATAR_CLASSES = ['ea-avatar-a', 'ea-avatar-b', 'ea-avatar-c', 'ea-avatar-d', 'ea-avatar-e', 'ea-avatar-f']

function hashText(text: string): number {
  let hash = 0
  for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) >>> 0
  return hash
}

export function Avatar({
  name,
  label,
  size = 'md',
  kind,
}: {
  name: string
  label?: string
  size?: 'sm' | 'md' | 'lg'
  kind?: 'lead' | 'worker' | 'user' | 'system'
}): ReactNode {
  const initial = label ?? (name ? name.slice(0, 1) : '?')
  const palette = kind === 'lead' ? 'ea-avatar-lead' : kind === 'user' ? 'ea-avatar-user' : AVATAR_CLASSES[hashText(name) % AVATAR_CLASSES.length]
  return <span className={`ea-avatar ea-avatar-${size} ${palette}`}>{initial}</span>
}

/* ------------------------------------------------------------------ */
/* tabs / segmented                                                    */
/* ------------------------------------------------------------------ */

export interface TabDef {
  key: string
  label: ReactNode
  badge?: ReactNode
}

export function Tabs({ tabs, active, onChange, className, panelId }: { tabs: TabDef[]; active: string; onChange: (key: string) => void; className?: string; panelId?: string }): ReactNode {
  return (
    <div className={`ea-tabs${className ? ` ${className}` : ''}`} role="tablist">
      {tabs.map(tab => (
        <button
          key={tab.key}
          role="tab"
          id={panelId === undefined ? undefined : `${panelId}-tab-${tab.key}`}
          aria-controls={panelId === undefined ? undefined : `${panelId}-panel-${tab.key}`}
          aria-selected={tab.key === active}
          className={`ea-tab${tab.key === active ? ' ea-tab-active' : ''}`}
          onClick={() => onChange(tab.key)}
        >
          {tab.label}
          {tab.badge !== undefined ? <span className="ea-tab-badge">{tab.badge}</span> : null}
        </button>
      ))}
    </div>
  )
}

export function Segmented({ items, value, onChange }: { items: Array<{ key: string; label: ReactNode }>; value: string; onChange: (key: string) => void }): ReactNode {
  return (
    <div className="ea-segmented" role="group">
      {items.map(item => (
        <button
          key={item.key}
          type="button"
          aria-pressed={item.key === value}
          className={`ea-segment${item.key === value ? ' ea-segment-active' : ''}`}
          onClick={() => onChange(item.key)}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* async states                                                        */
/* ------------------------------------------------------------------ */

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }): ReactNode {
  return (
    <div className="ea-empty">
      {icon ? <div className="ea-empty-icon">{icon}</div> : null}
      <h2 className="ea-empty-title">{title}</h2>
      {description ? <p>{description}</p> : null}
      {action ? <div className="ea-empty-action">{action}</div> : null}
    </div>
  )
}

export function LoadingBlock({ label = '加载中…', rows = 3 }: { label?: string; rows?: number }): ReactNode {
  return (
    <div className="ea-loading" aria-busy="true">
      <div className="ea-loading-label">
        <span className="ea-spinner" /> {label}
      </div>
      <div className="ea-skeleton-list">
        {Array.from({ length: rows }).map((_, index) => (
          <div className="ea-skeleton" key={index} />
        ))}
      </div>
    </div>
  )
}

export function ErrorBanner({ message, onRetry, hint }: { message: string; onRetry?: () => void; hint?: ReactNode }): ReactNode {
  return (
    <div className="ea-banner ea-banner-danger" role="alert">
      <div className="ea-banner-body">
        <strong>请求失败：</strong> {message}
        {hint ? <div className="ea-banner-hint">{hint}</div> : null}
      </div>
      {onRetry ? (
        <button className="ea-btn ea-btn-sm" onClick={onRetry}>
          重试
        </button>
      ) : null}
    </div>
  )
}

export function DegradedBanner({ error, what }: { error?: string; what?: string }): ReactNode {
  return (
    <div className="ea-banner ea-banner-warn">
      <div className="ea-banner-body">
        <strong>演示数据：</strong>
        {what ? `${what}的 Host API 尚未接入` : 'Host API 尚未接入'}，当前展示内置演示数据；接入后自动切换真实数据。
        {error ? <div className="ea-banner-hint">原因：{error}</div> : null}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* forms                                                               */
/* ------------------------------------------------------------------ */

export function Field({ label, hint, children, required }: { label: ReactNode; hint?: ReactNode; children: ReactNode; required?: boolean }): ReactNode {
  return (
    <label className="ea-field">
      <span className="ea-field-label">
        {label}
        {required ? <span className="ea-required">*</span> : null}
      </span>
      {children}
      {hint ? <span className="ea-field-hint">{hint}</span> : null}
    </label>
  )
}

export function TextInput(props: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  type?: string
  onEnter?: () => void
}): ReactNode {
  return (
    <input
      className="ea-input"
      type={props.type ?? 'text'}
      value={props.value}
      placeholder={props.placeholder}
      disabled={props.disabled}
      onChange={event => props.onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && props.onEnter) {
          event.preventDefault()
          props.onEnter()
        }
      }}
    />
  )
}

export function TextArea(props: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  rows?: number
  disabled?: boolean
}): ReactNode {
  return (
    <textarea
      className="ea-textarea"
      rows={props.rows ?? 4}
      value={props.value}
      placeholder={props.placeholder}
      disabled={props.disabled}
      onChange={event => props.onChange(event.target.value)}
    />
  )
}

export function Select({
  value,
  onChange,
  options,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string; disabled?: boolean }>
  disabled?: boolean
}): ReactNode {
  return (
    <select className="ea-select" value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
      {options.map(option => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: ReactNode; disabled?: boolean }): ReactNode {
  return (
    <label className={`ea-checkbox${disabled ? ' ea-checkbox-disabled' : ''}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder?: string }): ReactNode {
  return (
    <div className="ea-search">
      <SearchIcon size={14} />
      <input value={value} placeholder={placeholder ?? '搜索'} onChange={event => onChange(event.target.value)} />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* overlays                                                            */
/* ------------------------------------------------------------------ */

/**
 * Keep a dialog reachable by keyboard: move focus in, trap Tab, close on Escape,
 * and return focus to the trigger on close.
 * @param open - whether the panel is rendered.
 * @param onClose - close callback.
 * @returns the ref to attach to the dialog element.
 */
const openDialogStack: symbol[] = []

function useDialogFocus<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const panelRef = useRef<T | null>(null)
  const tokenRef = useRef<symbol>(Symbol('dialog'))
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return undefined
    const token = tokenRef.current
    openDialogStack.push(token)
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const panel = panelRef.current
    const overlay = panel?.closest('.ea-overlay') ?? null
    const inertSiblings: Array<{ element: HTMLElement; hadInert: boolean }> = []
    if (overlay !== null) {
      for (const child of document.body.children) {
        if (!(child instanceof HTMLElement) || child === overlay) continue
        if (child.classList.contains('ea-overlay') || child.classList.contains('ea-toasts')) continue
        if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE' || child.tagName === 'LINK') continue
        inertSiblings.push({ element: child, hadInert: child.hasAttribute('inert') })
        child.setAttribute('inert', '')
      }
    }
    const focusables = (): HTMLElement[] => panel === null
      ? []
      : [...panel.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter(element => !element.hasAttribute('disabled') && element.offsetParent !== null)
    const first = focusables()[0]
    ;(first ?? panel)?.focus()
    const onKey = (event: KeyboardEvent): void => {
      // Only the topmost dialog handles Tab/Escape; stacking must not close the
      // dialog underneath with the same key press.
      if (openDialogStack[openDialogStack.length - 1] !== token) return
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab' || panel === null) return
      const items = focusables()
      if (items.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }
      const head = items[0]!
      const tail = items[items.length - 1]!
      if (event.shiftKey && document.activeElement === head) {
        event.preventDefault()
        tail.focus()
      } else if (!event.shiftKey && document.activeElement === tail) {
        event.preventDefault()
        head.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      const index = openDialogStack.indexOf(token)
      if (index !== -1) openDialogStack.splice(index, 1)
      for (const record of inertSiblings) {
        if (!record.hadInert) record.element.removeAttribute('inert')
      }
      previous?.focus()
    }
  }, [open])
  return panelRef
}

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 560,
}: {
  open: boolean
  title: ReactNode
  subtitle?: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: number
}): ReactNode {
  const titleId = useId()
  const panelRef = useDialogFocus<HTMLElement>(open, onClose)

  if (!open) return null
  // The Session header clips its title cluster (overflow: clip + mask), and a
  // fixed overlay cannot escape that box. Rendering at the document root keeps
  // the drawer visible from every host seat.
  const content = (
    <div className="ea-overlay" onMouseDown={(event) => { event.preventDefault(); onClose() }}>
      <aside className="ea-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} style={{ width }} onMouseDown={event => event.stopPropagation()} aria-label={typeof title === 'string' ? title : '详情'}>
        <header className="ea-drawer-head">
          <div>
            <h2 className="ea-drawer-title" id={titleId}>{title}</h2>
            {subtitle ? <div className="ea-drawer-sub">{subtitle}</div> : null}
          </div>
          <button className="ea-icon-btn" onClick={onClose} aria-label="关闭">
            <CloseIcon size={16} />
          </button>
        </header>
        <div className="ea-drawer-body">{children}</div>
        {footer ? <footer className="ea-drawer-foot">{footer}</footer> : null}
      </aside>
    </div>
  )
  return typeof document === 'undefined' ? content : createPortal(content, document.body)
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 560,
}: {
  open: boolean
  title: ReactNode
  subtitle?: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: number
}): ReactNode {
  const titleId = useId()
  const panelRef = useDialogFocus<HTMLDivElement>(open, onClose)

  if (!open) return null
  // Portal like Drawer: the app root becomes inert while a dialog is open, and
  // a modal rendered inside that root would itself become unclickable.
  const content = (
    <div className="ea-overlay ea-overlay-center" onMouseDown={(event) => { event.preventDefault(); onClose() }}>
      <div className="ea-modal" ref={panelRef} tabIndex={-1} style={{ width }} onMouseDown={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="ea-drawer-head">
          <div>
            <h2 className="ea-drawer-title" id={titleId}>{title}</h2>
            {subtitle ? <div className="ea-drawer-sub">{subtitle}</div> : null}
          </div>
          <button className="ea-icon-btn" onClick={onClose} aria-label="关闭">
            <CloseIcon size={16} />
          </button>
        </header>
        <div className="ea-drawer-body">{children}</div>
        {footer ? <footer className="ea-drawer-foot">{footer}</footer> : null}
      </div>
    </div>
  )
  return typeof document === 'undefined' ? content : createPortal(content, document.body)
}

/* ------------------------------------------------------------------ */
/* misc                                                                */
/* ------------------------------------------------------------------ */

export function KVList({ items }: { items: Array<{ key: string; label: ReactNode; value: ReactNode; mono?: boolean }> }): ReactNode {
  return (
    <dl className="ea-kv">
      {items.map(item => (
        <div className="ea-kv-row" key={item.key}>
          <dt>{item.label}</dt>
          <dd className={item.mono ? 'ea-mono ea-kv-mono' : undefined}>{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function CodeBlock({ value, maxHeight = 320 }: { value: unknown; maxHeight?: number }): ReactNode {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  return (
    <pre className="ea-codeblock" style={{ maxHeight }}>
      {text}
    </pre>
  )
}

export function Progress({ value, max }: { value: number; max: number }): ReactNode {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
  return (
    <div className="ea-progress" title={`${value}/${max}`}>
      <div className="ea-progress-bar" style={{ width: `${percent}%` }} />
    </div>
  )
}

export function Spinner({ label }: { label?: string }): ReactNode {
  return (
    <span className="ea-inline-loading">
      <span className="ea-spinner" /> {label ?? '加载中…'}
    </span>
  )
}

export function TimeAgo({ iso, prefix }: { iso?: string; prefix?: string }): ReactNode {
  if (!iso) return <span className="ea-muted">—</span>
  return (
    <time className="ea-time" dateTime={iso} title={formatDateTime(iso)}>
      {prefix ? `${prefix} ` : ''}
      {relativeTime(iso)}
    </time>
  )
}

export function MetaDot(): ReactNode {
  return <span className="ea-meta-dot">·</span>
}

export function InlineError({ message }: { message?: string }): ReactNode {
  if (!message) return null
  return (
    <p className="ea-error ea-inline-error">
      <AlertIcon size={13} /> {message}
    </p>
  )
}

export function safeText(error: unknown): string {
  return errorText(error)
}
