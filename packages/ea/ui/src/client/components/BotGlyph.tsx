/**
 * Bot avatar: a filled blob with two eyes.
 *
 * Every surface that names a Bot draws this mark, so one Bot keeps the same
 * silhouette in the shortcut tiles, the Bot list, the header stack and the
 * profile panel. Size drives it; color comes from the Bot.
 * @module @deepseek-ai/dsh-ea-ui/client/components/BotGlyph
 */

import type { ReactNode } from 'react'

/** Props of one Bot mark. */
export interface BotGlyphProps {
  /** Blob fill; the Bot's avatar color. */
  readonly color: string
  /** Square edge in pixels. */
  readonly size: number
  /** Extra class for placement. */
  readonly className?: string
}

/**
 * Draw one Bot mark.
 * @param props - color, size and placement class.
 * @returns the blob element.
 */
export function BotGlyph({ color, size, className }: BotGlyphProps): ReactNode {
  return (
    <span
      className={className === undefined ? 'ea-glyph' : `ea-glyph ${className}`}
      style={{ width: size, height: size, background: color }}
      aria-hidden="true"
    >
      <span className="ea-glyph-eye" />
      <span className="ea-glyph-eye" />
    </span>
  )
}
