/**
 * Three-dimensional Bot mark for the shortcut tiles.
 *
 * The resting pose tilts a rounded cube away from the viewer; hovering or
 * focusing its tile turns the front face toward the viewer and squares the
 * corners. Depth comes from three rendered faces, so no animation library is
 * needed.
 * @module @deepseek-ai/dsh-ea-ui/client/components/BotAvatar3D
 */
import type { CSSProperties, ReactNode } from 'react'

/** Props of one 3D Bot mark. */
export interface BotAvatar3DProps {
  /** Front-face color, normally the Bot's avatar color. */
  readonly color: string
  /** Square edge in pixels. */
  readonly size: number
  /** Extra class for placement. */
  readonly className?: string
}

/**
 * Draw the 3D Bot mark.
 * @param props - color, size and placement class.
 * @returns the perspective stage and its faces.
 */
export function BotAvatar3D({ color, size, className }: BotAvatar3DProps): ReactNode {
  const style = {
    width: size,
    height: size,
    '--ea-avatar-color': color,
    '--ea-avatar-size': `${size}px`,
  } as CSSProperties
  return (
    <span className={className === undefined ? 'ea-avatar3d' : `ea-avatar3d ${className}`} style={style} aria-hidden="true">
      <span className="ea-avatar3d-stage">
        <span className="ea-avatar3d-face ea-avatar3d-front">
          <span className="ea-avatar3d-eye" />
          <span className="ea-avatar3d-eye" />
        </span>
        <span className="ea-avatar3d-face ea-avatar3d-back" />
      </span>
    </span>
  )
}
