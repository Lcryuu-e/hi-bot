/**
 * Locate and read the product's Bot design standard.
 *
 * The repository file is the single source. Packaging copies it beside the
 * runtime so the installed Host can serve it without duplicating its content
 * in source.
 * @module @deepseek-ai/dsh-ea-host/services/bot-design-doc
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Product filename for the Bot design standard. */
export const BOT_DESIGN_DOC_FILENAME = 'HIBOT-BOT-DESIGN.md'

/**
 * Resolve the design standard from the nearest ancestor directory.
 * @returns absolute path to the design standard.
 */
export function resolveBotDesignDocPath(): string {
  let directory = dirname(fileURLToPath(import.meta.url))
  for (let depth = 0; depth < 12; depth += 1) {
    const candidate = join(directory, BOT_DESIGN_DOC_FILENAME)
    if (existsSync(candidate)) return candidate
    const parent = dirname(directory)
    if (parent === directory) break
    directory = parent
  }
  throw new Error(`${BOT_DESIGN_DOC_FILENAME} was not found from ${fileURLToPath(import.meta.url)}`)
}

/**
 * Read the Bot design standard shipped with this product.
 * @returns UTF-8 Markdown content.
 */
export function readBotDesignDoc(): string {
  return readFileSync(resolveBotDesignDocPath(), 'utf8')
}
