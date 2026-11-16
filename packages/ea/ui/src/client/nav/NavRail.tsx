/**
 * The product's app-level navigation rail.
 *
 * The left column leads with this strip: Bot, projects, and the board. It is
 * the entry for every top-level surface, so the project pane no longer needs a
 * back control and the Bot pane does not spend a row on a project launcher.
 * The shell keeps the collapse control and the account/settings seats in the
 * same strip; this occupant draws only the navigation.
 * @module @deepseek-ai/dsh-ea-ui/client/nav/NavRail
 */

import type { ReactNode } from 'react'
import { BoardIcon, BotsIcon, ProjectsIcon } from '../icons.tsx'

/** Owner share the sidebar shell passes to the rail. */
export interface EaNavRailOwnerProps {
  /** Whether the column renders wide content (false = 56px rail). */
  readonly wide: boolean
  /** Whether the column is collapsed, including the crossfade window. */
  readonly collapsed: boolean
  /** Toggle the column through the layout service. */
  readonly toggleSidebar: () => void
}

/** What the plugin body adds to the rail. */
export interface EaNavRailInjected {
  /** Top-level surface the column currently shows. */
  readonly mode: 'home' | 'projects' | 'board'
  /** Show the Bot hub. */
  readonly onHome: () => void
  /** Show the project surface. */
  readonly onProjects: () => void
  /** Show the board. */
  readonly onBoard: () => void
}

/** One rail entry: a glyph over its label when wide, the glyph alone when collapsed. */
function NavItem({ label, icon, active, wide, onClick }: {
  label: string
  icon: ReactNode
  active: boolean
  wide: boolean
  onClick: () => void
}): ReactNode {
  return (
    <button
      type="button"
      className={active ? 'ea-nav-item ea-nav-item-active' : 'ea-nav-item'}
      aria-current={active ? 'page' : undefined}
      aria-label={wide ? undefined : label}
      title={wide ? undefined : label}
      onClick={onClick}
    >
      {icon}
      {wide ? <span className="ea-nav-label">{label}</span> : null}
    </button>
  )
}

/**
 * Render the navigation rail.
 * @param props - column state plus the surface selection and its callbacks.
 * @returns the rail element.
 */
export function NavRail(props: EaNavRailOwnerProps & EaNavRailInjected): ReactNode {
  const { wide } = props
  const iconSize = wide ? 22 : 20
  return (
    <nav className={wide ? 'ea-nav' : 'ea-nav ea-nav-compact'} aria-label="主导航">
      <NavItem
        label="Bot"
        icon={<BotsIcon size={iconSize} />}
        active={props.mode === 'home'}
        wide={wide}
        onClick={props.onHome}
      />
      <NavItem
        label="项目"
        icon={<ProjectsIcon size={iconSize} />}
        active={props.mode === 'projects'}
        wide={wide}
        onClick={props.onProjects}
      />
      <NavItem
        label="看板"
        icon={<BoardIcon size={iconSize} />}
        active={props.mode === 'board'}
        wide={wide}
        onClick={props.onBoard}
      />
    </nav>
  )
}
