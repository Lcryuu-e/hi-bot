/**
 * The left column's primary action row.
 *
 * The Bot hub keeps the inbox here, beside the shell's collapse control. The
 * project surface replaces the row with the New Project action the Host
 * requires; returning to the hub is the navigation rail's job, so this row
 * never carries a back control.
 * @module @deepseek-ai/dsh-ea-ui/client/sidebar/SidebarHeader
 */

import { useState, type ReactNode } from 'react'
import type { Project } from '@ea/shared'
import { AlertIcon, ApprovalsIcon, PlusIcon } from '../icons.tsx'
import { NewProjectDialog } from '../project/NewProjectDialog.tsx'

/** Owner share the sidebar shell passes to this row. */
export interface EaSidebarHeaderOwnerProps {
  /** Whether the column renders wide content (false = 56px rail). */
  readonly wide: boolean
  /** Whether the column is collapsed, including the crossfade window. */
  readonly collapsed: boolean
  /** Whether the page allows starting a Session. */
  readonly canStartSession: boolean
}

/** What the plugin body adds to the row. */
export interface EaSidebarHeaderInjected {
  /** Browsing surface the column currently shows. */
  readonly mode: 'home' | 'projects' | 'board'
  /** Pending approvals waiting for a decision. */
  readonly inboxCount: number
  /** Open Attention items waiting for a human decision. */
  readonly attentionCount: number
  /** Show pending approvals. */
  readonly onOpenApprovals: () => void
  /** Show the cross-project Attention inbox. */
  readonly onOpenAttention: () => void
  /** Open the new-Bot dialog. */
  readonly onCreateBot: () => void
  /** Called once a new project exists, so the caller can refresh what it lists. */
  readonly onProjectCreated: (project: Project) => void
}

/**
 * Render the primary action row.
 * @param props - owner state plus the product callbacks.
 * @returns the row element.
 */
export function SidebarHeader(props: EaSidebarHeaderOwnerProps & EaSidebarHeaderInjected): ReactNode {
  const { wide } = props
  const [creating, setCreating] = useState(false)

  if (props.mode === 'home') {
    if (!wide) return null
    return (
      <div className="ea-head">
        <button
          type="button"
          className="ea-head-icon"
          onClick={props.onOpenApprovals}
          aria-label={props.inboxCount > 0 ? `审批（${props.inboxCount} 项）` : '审批'}
          title="待我审批"
        >
          <ApprovalsIcon size={20} />
          {props.inboxCount > 0 ? <span className="ea-head-badge">{props.inboxCount}</span> : null}
        </button>
        <button
          type="button"
          className="ea-head-icon"
          onClick={props.onOpenAttention}
          aria-label={props.attentionCount > 0 ? `待你决定（${props.attentionCount} 项）` : '待你决定'}
          title="待你决定"
        >
          <AlertIcon size={19} />
          {props.attentionCount > 0 ? <span className="ea-head-badge ea-head-badge-attention">{props.attentionCount}</span> : null}
        </button>
        <button
          type="button"
          className="ea-head-icon"
          onClick={props.onCreateBot}
          aria-label="新建 Bot"
          title="新建 Bot"
        >
          <PlusIcon size={18} />
        </button>
      </div>
    )
  }

  return (
    <div className={wide ? 'ea-head ea-head-project' : 'ea-head'}>
      {wide ? (
        <button type="button" className="ea-new-project" onClick={() => { setCreating(true) }}>
          <PlusIcon size={14} />
          <span>新建项目</span>
        </button>
      ) : null}
      <NewProjectDialog
        open={creating}
        onClose={() => { setCreating(false) }}
        onCreated={(project) => {
          setCreating(false)
          props.onProjectCreated(project)
        }}
      />
    </div>
  )
}
