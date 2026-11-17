/**
 * Large Bot mark for the shortcut cards.
 *
 * The mark is a shaded volume (sphere or rounded cube) with eyes sitting on its
 * surface. The eyes rest toward the upper right and follow the pointer across
 * the card, easing with a short trailing transition.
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
  /** Front color; shading derives from it. */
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
 * @returns the shaded mark with its animated eyes.
 */
export function BotAvatar({ color, size, shape, gaze, className }: BotAvatarProps): ReactNode {
  const distance = Math.min(1, Math.hypot(gaze.x, gaze.y))
  const style = {
    width: size,
    height: size,
    '--ea-avatar-color': color,
    '--gaze-x': `${(gaze.x * 16).toFixed(2)}%`,
    '--gaze-y': `${(gaze.y * 15).toFixed(2)}%`,
    '--eye-tilt': gaze.active ? '0deg' : '20deg',
    '--eye-scale': `${(1 - distance * 0.07).toFixed(3)}`,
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
