/**
 * The left column's primary action row.
 *
 * The Bot hub puts the inbox and the project entry here, in the row the native
 * shell reserves for New Session. The project surface replaces that row with a
 * back control and the New Project action the Host requires.
 * @module @deepseek-ai/dsh-ea-ui/client/sidebar/SidebarHeader
 */

import { useState, type ReactNode } from 'react'
import type { Project } from '@ea/shared'
import { ChevronLeftIcon, InboxIcon, PlusIcon, ProjectsIcon } from '../icons.tsx'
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
export interface SidebarHeaderInjected {
  /** Browsing surface the column currently shows. */
  readonly mode: 'home' | 'projects'
  /** Pending approvals waiting for a decision. */
  readonly inboxCount: number
  /** Projects the Host knows, shown beside the entry. */
  readonly projectCount: number
  /** Show the project surface. */
  readonly onOpenProjects: () => void
  /** Return to the Bot hub. */
  readonly onBackHome: () => void
  /** Show pending approvals. */
  readonly onOpenApprovals: () => void
  /** Called once a new project exists, so the caller can reveal it. */
  readonly onProjectCreated: (project: Project) => void
}

/** One icon control of the row. */
function iconButton(label: string, icon: ReactNode, onClick: () => void, extra?: ReactNode): ReactNode {
  return (
    <button type="button" className="ea-head-icon" onClick={onClick} aria-label={label} title={label}>
      {icon}
      {extra}
    </button>
  )
}

/**
 * Render the primary action row.
 * @param props - owner state plus the product callbacks.
 * @returns the row element.
 */
export function SidebarHeader(props: EaSidebarHeaderOwnerProps & SidebarHeaderInjected): ReactNode {
  const { wide } = props
  const [creating, setCreating] = useState(false)

  if (props.mode === 'projects') {
    return (
      <div className={wide ? 'ea-head ea-head-project' : 'ea-head ea-head-project ea-head-rail'}>
        {iconButton('返回', <ChevronLeftIcon size={wide ? 16 : 18} />, props.onBackHome, undefined)}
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

  if (!wide) {
    return (
      <div className="ea-head ea-head-rail">
        {iconButton('项目', <ProjectsIcon size={18} />, props.onOpenProjects)}
      </div>
    )
  }

  return (
    <div className="ea-head">
      {iconButton(
        '收件箱',
        <InboxIcon size={16} />,
        props.onOpenApprovals,
        props.inboxCount > 0 ? <span className="ea-head-badge">{props.inboxCount}</span> : undefined,
      )}
      <button type="button" className="ea-head-projects" onClick={props.onOpenProjects} title="项目">
        <ProjectsIcon size={15} />
        <span>项目</span>
        <span className="ea-head-count">{props.projectCount}</span>
      </button>
    </div>
  )
}
