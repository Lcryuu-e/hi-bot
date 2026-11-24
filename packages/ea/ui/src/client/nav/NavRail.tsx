/**
 * The product's app-level navigation rail.
 *
 * The left column leads with this strip: brand mark, Bot, projects, and the
 * board. It is the entry for every top-level surface, so the project pane no
 * longer needs a back control and the Bot pane does not spend a row on a
 * project launcher. The shell keeps the collapse control and the account/
 * settings seats in the same strip; this occupant draws the brand and the
 * navigation. Labels stay visible in the collapsed rail to match the product
 * design.
 * @module @deepseek-ai/dsh-ea-ui/client/nav/NavRail
 */

import type { ReactNode } from 'react'
import { FishLogo } from '@deepseek-ai/dsh-client-ui-primitives'
import { BoardIcon, BotsIcon, ProjectsIcon, SettingsIcon } from '../icons.tsx'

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
  /** Whether a project is open, enabling its config shortcut. */
  readonly projectActive: boolean
  /** Open the current project's configuration. */
  readonly onProjectConfig: () => void
}

/** One rail entry: a glyph over its label. */
function NavItem({ label, icon, active, onClick }: {
  label: string
  icon: ReactNode
  active: boolean
  onClick: () => void
}): ReactNode {
  return (
    <button
      type="button"
      className={active ? 'ea-nav-item ea-nav-item-active' : 'ea-nav-item'}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
    >
      {icon}
      <span className="ea-nav-label">{label}</span>
    </button>
  )
}

/**
 * Render the navigation rail.
 * @param props - column state plus the surface selection and its callbacks.
 * @returns the rail element.
 */
function BrowserTrafficLights(): ReactNode {
  return (
    <span className="ea-browser-lights" aria-hidden="true">
      <i className="ea-browser-light ea-browser-light-red" />
      <i className="ea-browser-light ea-browser-light-yellow" />
      <i className="ea-browser-light ea-browser-light-green" />
    </span>
  )
}

export function NavRail(props: EaNavRailOwnerProps & EaNavRailInjected): ReactNode {
  const iconSize = 21
  return (
    <div className={props.wide ? 'ea-nav-rail' : 'ea-nav-rail ea-nav-rail-compact'}>
      <BrowserTrafficLights />
      <span className="ea-rail-brand" aria-hidden="true"><FishLogo size={18} /></span>
      <nav className="ea-nav" aria-label="主导航">
        <NavItem
          label="Bot"
          icon={<BotsIcon size={iconSize} />}
          active={props.mode === 'home'}
          onClick={props.onHome}
        />
        <NavItem
          label="项目"
          icon={<ProjectsIcon size={iconSize} />}
          active={props.mode === 'projects'}
          onClick={props.onProjects}
        />
        <NavItem
          label="看板"
          icon={<BoardIcon size={iconSize} />}
          active={props.mode === 'board'}
          onClick={props.onBoard}
        />
        {props.projectActive ? (
          <NavItem
            label="项目配置"
            icon={<SettingsIcon size={iconSize} />}
            active={false}
            onClick={props.onProjectConfig}
          />
        ) : null}
      </nav>
    </div>
  )
}
