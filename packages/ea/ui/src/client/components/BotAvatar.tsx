/**
 * Bot mark: a solid SVG silhouette with the eyes cut out as capsule holes,
 * following the Grok Bot construction. The hole pair follows the pointer with
 * a short eased trail; the square mask turns upright while hovered.
 * @module @deepseek-ai/dsh-ea-ui/client/components/BotAvatar
 */
import { useEffect, useId, useRef, type ReactNode } from 'react'

/** Pointer gaze in normalized card coordinates (-1..1). */
export interface BotAvatarGaze {
  /** -1 left, 1 right. */
  readonly x: number
  /** -1 top, 1 bottom. */
  readonly y: number
}

/** Props of one large Bot mark. */
export interface BotAvatarProps {
  /** Solid silhouette color. */
  readonly color: string
  /** Rendered wrapper edge in pixels. */
  readonly size: number
  /** Card shape: the middle shortcut is square, the others are circles. */
  readonly shape: 'circle' | 'square'
  /** Current pointer gaze; omitted renders the static mark. */
  readonly gaze?: BotAvatarGaze
  /** Extra class for placement. */
  readonly className?: string
}

/** SVG source box matching the Grok Bot mark. */
const VIEWBOX = 192
/** Rest center of the eye hole pair in the source box. */
const EYE_CENTER = { x: 112, y: 76 }

/**
 * Draw the large Bot mark.
 * @param props - color, size, shape, optional gaze and placement class.
 * @returns the masked SVG silhouette.
 */
export function BotAvatar({ color, size, shape, gaze, className }: BotAvatarProps): ReactNode {
  const rawId = useId()
  const maskId = `ea-bot-mask-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const clipId = `ea-bot-clip-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  // The Grok mark fills 60% of its 192 box; render the box larger so the body
  // matches the 60px shortcut size.
  const box = Math.round(size * 1.533)
  const eyeRotation = shape === 'square' ? -17 : -35
  const eyeRef = useRef<SVGGElement>(null)
  const current = useRef({ x: 0, y: 0, scale: 1 })
  const target = useRef({ x: 0, y: 0, scale: 1 })
  const frame = useRef(0)
  const previous = useRef(0)
  const distance = Math.min(1, Math.hypot(gaze?.x ?? 0, gaze?.y ?? 0))
  let offsetX = (gaze?.x ?? 0) * 14
  let offsetY = (gaze?.y ?? 0) * 12
  const centerX = EYE_CENTER.x + offsetX - 96
  const centerY = EYE_CENTER.y + offsetY - 96
  const centerDistance = Math.hypot(centerX, centerY)
  // Keep the capsule pair inside the 58r silhouette: clamp the pair center to
  // 30.5r, leaving room for the 18.8r hole corner and its edge easing.
  if (centerDistance > 31) {
    const k = 31 / centerDistance
    offsetX = 96 + centerX * k - EYE_CENTER.x
    offsetY = 96 + centerY * k - EYE_CENTER.y
  }
  target.current = {
    x: offsetX,
    y: offsetY,
    scale: 1 - distance * 0.12,
  }
  useEffect(() => {
    const apply = (): void => {
      const eye = eyeRef.current
      if (eye === null) return
      const { x, y, scale } = current.current
      eye.setAttribute('transform', `translate(${EYE_CENTER.x + x} ${EYE_CENTER.y + y}) rotate(${eyeRotation}) scale(${scale})`)
    }
    const tick = (now: number): void => {
      const delta = Math.min(64, now - previous.current)
      previous.current = now
      const k = 1 - Math.exp(-delta / 85)
      const c = current.current
      const goal = target.current
      c.x += (goal.x - c.x) * k
      c.y += (goal.y - c.y) * k
      c.scale += (goal.scale - c.scale) * k
      apply()
      if (Math.abs(goal.x - c.x) + Math.abs(goal.y - c.y) + Math.abs(goal.scale - c.scale) > 0.002) {
        frame.current = requestAnimationFrame(tick)
      } else {
        frame.current = 0
      }
    }
    apply()
    if (frame.current === 0) {
      previous.current = performance.now()
      frame.current = requestAnimationFrame(tick)
    }
    return () => {
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [gaze?.x, gaze?.y, eyeRotation])
  return (
    <span
      className={className === undefined ? `ea-bot-avatar ea-bot-avatar-${shape}` : `ea-bot-avatar ea-bot-avatar-${shape} ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={box} height={box} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`} focusable="false">
        <defs>
          <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
            {shape === 'circle'
              ? <circle cx="96" cy="96" r="54.5" />
              : <rect x="41.5" y="41.5" width="109" height="109" rx="27" />}
          </clipPath>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={VIEWBOX} height={VIEWBOX}>
            <rect width={VIEWBOX} height={VIEWBOX} fill="#fff" />
            <g clipPath={`url(#${clipId})`}>
              <g
                ref={eyeRef}
                className="ea-bot-avatar-eyes"
                transform={`translate(${EYE_CENTER.x} ${EYE_CENTER.y}) rotate(${eyeRotation}) scale(1)`}
              >
                <rect x="-23" y="-17" width="16" height="34" rx="8" fill="#000" />
                <rect x="7" y="-17" width="16" height="34" rx="8" fill="#000" />
              </g>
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
