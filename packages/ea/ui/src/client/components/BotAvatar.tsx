/**
 * Bot mark copied from the Grok Bot construction: a solid silhouette with the
 * eyes cut out as capsule holes. Circles and the rounded square share the same
 * marking; the square is turned -10 degrees as in the reference composition.
 * @module @deepseek-ai/dsh-ea-ui/client/components/BotAvatar
 */
import { useId, type ReactNode } from 'react'

/** Props of one large Bot mark. */
export interface BotAvatarProps {
  /** Solid silhouette color. */
  readonly color: string
  /** Rendered wrapper edge in pixels. */
  readonly size: number
  /** Card shape: the middle shortcut is square, the others are circles. */
  readonly shape: 'circle' | 'square'
  /** Extra class for placement. */
  readonly className?: string
}

/** SVG source box matching the Grok Bot mark. */
const VIEWBOX = 192

/**
 * Draw the large Bot mark.
 * @param props - color, size, shape and placement class.
 * @returns the masked SVG silhouette.
 */
export function BotAvatar({ color, size, shape, className }: BotAvatarProps): ReactNode {
  const rawId = useId()
  const maskId = `ea-bot-mask-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  // The Grok mark fills 60% of its 192 box; render the box larger so the body
  // matches the 60px shortcut size.
  const box = Math.round(size * 1.533)
  const eyeRotation = shape === 'square' ? -17 : -35
  return (
    <span
      className={className === undefined ? `ea-bot-avatar ea-bot-avatar-${shape}` : `ea-bot-avatar ea-bot-avatar-${shape} ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={box} height={box} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`} focusable="false">
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={VIEWBOX} height={VIEWBOX}>
            <rect width={VIEWBOX} height={VIEWBOX} fill="#fff" />
            <g transform={`translate(116 72) rotate(${eyeRotation})`}>
              <rect x="-23" y="-17" width="16" height="34" rx="8" fill="#000" />
              <rect x="7" y="-17" width="16" height="34" rx="8" fill="#000" />
            </g>
          </mask>
        </defs>
        {shape === 'circle'
          ? <circle cx="96" cy="96" r="58" fill={color} mask={`url(#${maskId})`} />
          : <rect x="38" y="38" width="116" height="116" rx="30" fill={color} mask={`url(#${maskId})`} />}
      </svg>
    </span>
  )
}
