/**
 * Large Bot mark for the shortcut cards.
 *
 * A flat solid mark in the card's shape (circle or rounded square). The eyes
 * rest toward the upper right and turn to face the viewer while the card is
 * hovered or focused; no extra plate or translucency sits behind the mark.
 * @module @deepseek-ai/dsh-ea-ui/client/components/BotAvatar
 */
import type { CSSProperties, ReactNode } from 'react'

/** Props of one large Bot mark. */
export interface BotAvatarProps {
  /** Solid fill; the Bot's avatar color. */
  readonly color: string
  /** Square edge in pixels. */
  readonly size: number
  /** Card shape: the middle shortcut is square, the others are circles. */
  readonly shape: 'circle' | 'square'
  /** Extra class for placement. */
  readonly className?: string
}

/**
 * Draw the large Bot mark.
 * @param props - color, size, shape and placement class.
 * @returns the mark with its two animated eyes.
 */
export function BotAvatar({ color, size, shape, className }: BotAvatarProps): ReactNode {
  const style = { width: size, height: size, background: color } as CSSProperties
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
