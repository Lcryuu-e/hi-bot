/**
 * Large Bot mark for the shortcut cards.
 *
 * The color is flat, and the volume comes from the eye layer moving on a
 * perspective plane: eyes rest at the upper right (or upright on the tilted
 * square), then follow the pointer with foreshortening near the edges.
 * @module @deepseek-ai/dsh-ea-ui/client/components/BotAvatar
 */
import type { CSSProperties, ReactNode } from 'react'

/** Pointer gaze in normalized card coordinates (-1..1). */
export interface BotAvatarGaze {
  /** -1 left, 1 right. */
  readonly x: number
  /** -1 top, 1 bottom. */
  readonly y: number
  /** Whether the pointer is currently over the card. */
  readonly active: boolean
}

/** Props of one large Bot mark. */
export interface BotAvatarProps {
  /** Flat front color. */
  readonly color: string
  /** Square edge in pixels. */
  readonly size: number
  /** Card shape: the middle shortcut is square, the others are circles. */
  readonly shape: 'circle' | 'square'
  /** Current pointer gaze. */
  readonly gaze: BotAvatarGaze
  /** Extra class for placement. */
  readonly className?: string
}

/**
 * Draw the large Bot mark.
 * @param props - color, size, shape, gaze and placement class.
 * @returns the flat mark with its surface eyes.
 */
export function BotAvatar({ color, size, shape, gaze, className }: BotAvatarProps): ReactNode {
  const active = gaze.active
  const distance = Math.min(1, Math.hypot(gaze.x, gaze.y))
  const style = {
    width: size,
    height: size,
    '--ea-avatar-color': color,
    '--ea-avatar-size': `${size}px`,
    '--gaze-x': `${(gaze.x * 18).toFixed(2)}%`,
    '--gaze-y': `${(gaze.y * 16).toFixed(2)}%`,
    '--gaze-z': `${(active ? -distance * distance * size * 0.22 : 0).toFixed(2)}px`,
    '--gaze-ry': `${active ? gaze.x * 20 : 0}deg`,
    '--gaze-rx': `${active ? -gaze.y * 16 : 0}deg`,
    '--eye-tilt': `${((shape === 'square' ? 0 : 135) + (active ? gaze.x * 6 : 0)).toFixed(1)}deg`,
    '--eye-frame-rotate': `${shape === 'square' && !active ? 10 : 0}deg`,
    '--eye-scale': `${(1 - (active ? distance * 0.12 : 0)).toFixed(3)}`,
  } as CSSProperties
  return (
    <span
      className={className === undefined ? `ea-bot-avatar ea-bot-avatar-${shape}` : `ea-bot-avatar ea-bot-avatar-${shape} ${className}`}
      style={style}
      aria-hidden="true"
    >
      <span className="ea-bot-avatar-eyes">
        <span className="ea-bot-avatar-eye" />
        <span className="ea-bot-avatar-eye" />
      </span>
    </span>
  )
}
