/**
 * Bot mark: a solid SVG silhouette with the eyes cut out as capsule holes,
 * following the Grok Bot construction. The hole pair follows the pointer with
 * a short eased trail; the square mask turns upright while hovered.
 * @module @deepseek-ai/dsh-ea-ui/client/components/BotAvatar
 */
import { useEffect, useId, useRef, type ReactNode } from 'react'

/** Available Bot silhouette shapes. */
export type BotAvatarShape = 'circle' | 'square' | 'triangle'

/** Fixed colors used to generate a Bot's avatar without user configuration. */
const AVATAR_COLORS = ['#2ee59d', '#7b61ff', '#3d8bff', '#f2a63b', '#e05c7a', '#48c7d8'] as const

/** Deterministic solid color for one Bot. */
export function botAvatarColor(seed: string): string {
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.codePointAt(0)!) % 997
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] as string
}

/** Pick a nearby palette color that differs from the previous row. */
export function botAvatarListColor(seed: string, previous: string | undefined): string {
  const base = botAvatarColor(seed)
  if (base !== previous) return base
  const index = AVATAR_COLORS.indexOf(base as typeof AVATAR_COLORS[number])
  return AVATAR_COLORS[(index + 1) % AVATAR_COLORS.length] as string
}

/** Pick a silhouette that differs from the previous compact row. */
export function botAvatarListShape(seed: string, previous: BotAvatarShape | undefined): BotAvatarShape {
  const shape = botAvatarShape(seed, true)
  if (shape !== previous) return shape
  const order: BotAvatarShape[] = ['circle', 'square', 'triangle']
  return order[(order.indexOf(shape) + 1) % order.length] as BotAvatarShape
}

/** Deterministic silhouette for one Bot; triangle is reserved for the compact list. */
export function botAvatarShape(seed: string, allowTriangle = false): BotAvatarShape {
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.codePointAt(0)!) % 997
  const shape = (['circle', 'square', 'triangle'] as const)[hash % 3] as BotAvatarShape
  return shape === 'triangle' && !allowTriangle ? 'square' : shape
}

/** Pointer gaze in normalized card coordinates (-1..1). */
export interface BotAvatarGaze {
  /** -1 left, 1 right. */
  readonly x: number
  /** -1 top, 1 bottom. */
  readonly y: number
}

/** Fixed look for one of the three large Bot shortcut cards. */
export interface BotShortcutLook {
  /** Slot color; large cards do not follow the Bot's own avatarColor. */
  readonly color: string
  /** Large cards only use round or square marks. */
  readonly shape: 'circle' | 'square'
}

/** Slot palette: lead, second worker, third worker. */
const SHORTCUT_LOOKS: readonly BotShortcutLook[] = [
  { color: AVATAR_COLORS[0], shape: 'circle' },
  { color: AVATAR_COLORS[1], shape: 'square' },
  { color: AVATAR_COLORS[2], shape: 'circle' },
]

/** Fallback used only if a caller renders more than three large shortcut cards. */
const DEFAULT_SHORTCUT_LOOK: BotShortcutLook = { color: AVATAR_COLORS[0], shape: 'circle' }

/**
 * Return the fixed look for one large shortcut slot.
 * @param index - Slot index (0-2) in the Bot hub.
 * @returns the fixed color and silhouette for that slot.
 */
export function botShortcutLook(index: number): BotShortcutLook {
  return SHORTCUT_LOOKS[index] ?? DEFAULT_SHORTCUT_LOOK
}

/** Props of one large Bot mark. */
export interface BotAvatarProps {
  /** Solid silhouette color. */
  readonly color: string
  /** Rendered wrapper edge in pixels. */
  readonly size: number
  /** Silhouette shape. */
  readonly shape: BotAvatarShape
  /** Current pointer gaze; omitted renders the static mark. */
  readonly gaze?: BotAvatarGaze
  /** Extra class for placement. */
  readonly className?: string
}

/** SVG source box matching the Grok Bot mark. */
const VIEWBOX = 192
/** Rest center of the eye hole pair in the source box. */
const EYE_CENTER = { x: 112, y: 76 }
/** Rounded upward triangle used by compact list avatars. */
const TRIANGLE_PATH = 'M96 30 Q105 30 110 39 L159 126 Q164 136 153 141 L39 141 Q28 136 33 126 L82 39 Q87 30 96 30 Z'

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
  const eyeRotation = shape === 'square' ? -17 : shape === 'triangle' ? -24 : -35
  const eyeRef = useRef<SVGGElement>(null)
  const restRotation = shape === 'square' ? -17 : shape === 'triangle' ? -17 : -35
  const eyeCenter = shape === 'triangle' ? { x: 98, y: 86 } : EYE_CENTER
  const current = useRef({ x: eyeCenter.x, y: eyeCenter.y, rotation: restRotation, scale: 1 })
  const target = useRef({ x: eyeCenter.x, y: eyeCenter.y, rotation: restRotation, scale: 1 })
  const frame = useRef(0)
  const previous = useRef(0)
  const active = gaze !== undefined
  const gx = gaze?.x ?? 0
  const gy = gaze?.y ?? 0
  const distance = Math.min(1, Math.hypot(gx, gy))
  // Idle: the mark rests up-right at its natural angle. Pointer: slide to the
  // front (body center) and turn upright, then drift on the sphere with the
  // pointer; the eased path supplies the in-between frames.
  target.current = active
    ? {
      x: 96 + (gx * 16),
      y: 96 + (gy * 14),
      rotation: gx * 10,
      scale: 1 - distance * 0.18,
    }
    : {
      x: eyeCenter.x,
      y: eyeCenter.y,
      rotation: restRotation,
      scale: 1,
    }
  useEffect(() => {
    const apply = (): void => {
      const eye = eyeRef.current
      if (eye === null) return
      const { x, y, rotation, scale } = current.current
      eye.setAttribute('transform', `translate(${x} ${y}) rotate(${rotation}) scale(${scale})`)
    }
    const tick = (now: number): void => {
      const delta = Math.min(64, now - previous.current)
      previous.current = now
      const k = 1 - Math.exp(-delta / 190)
      const c = current.current
      const goal = target.current
      c.x += (goal.x - c.x) * k
      c.y += (goal.y - c.y) * k
      c.rotation += (goal.rotation - c.rotation) * k
      c.scale += (goal.scale - c.scale) * k
      apply()
      if (Math.abs(goal.x - c.x) + Math.abs(goal.y - c.y) + Math.abs(goal.rotation - c.rotation) + Math.abs(goal.scale - c.scale) > 0.002) {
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
  }, [gaze?.x, gaze?.y, active, eyeRotation, shape])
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
              : shape === 'square'
                ? <rect x="41.5" y="41.5" width="109" height="109" rx="27" />
                : <path d={TRIANGLE_PATH} />}
          </clipPath>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={VIEWBOX} height={VIEWBOX}>
            <rect width={VIEWBOX} height={VIEWBOX} fill="#fff" />
            <g clipPath={`url(#${clipId})`}>
              <g
                ref={eyeRef}
                className="ea-bot-avatar-eyes"
                transform={`translate(${eyeCenter.x} ${eyeCenter.y}) rotate(${eyeRotation}) scale(1)`}
              >
                <rect x="-23" y="-17" width="16" height="34" rx="8" fill="#000" />
                <rect x="7" y="-17" width="16" height="34" rx="8" fill="#000" />
              </g>
            </g>
          </mask>
        </defs>
        {shape === 'circle'
          ? <circle cx="96" cy="96" r="58" fill={color} mask={`url(#${maskId})`} />
          : shape === 'square'
            ? <rect x="38" y="38" width="116" height="116" rx="30" fill={color} mask={`url(#${maskId})`} />
            : <path d={TRIANGLE_PATH} fill={color} mask={`url(#${maskId})`} />}
      </svg>
    </span>
  )
}
