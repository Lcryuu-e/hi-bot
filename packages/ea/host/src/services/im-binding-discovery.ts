/**
 * Discover IM chats that dsh-im has already bound to one Session.
 *
 * The /session command is the binding operation. Asking the user to register
 * the same fact again is redundant, so the settings page reads dsh-im's own
 * bot state files and shows the resulting channels.
 * @module @deepseek-ai/dsh-ea-host/im-binding-discovery
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveHibotHome } from '../product-home.ts'

/** One chat found in a dsh-im bot's session map. */
export interface DiscoveredImBinding {
  channel: 'feishu' | 'dingtalk' | 'wecom' | 'wecom-app' | 'weixin'
  imBotId: string
  conversationKey: string
}

const CHANNELS: Array<{ dir: string; channel: DiscoveredImBinding['channel'] }> = [
  { dir: 'dsh-feishu', channel: 'feishu' },
  { dir: 'dsh-dingtalk', channel: 'dingtalk' },
  { dir: 'dsh-wecom', channel: 'wecom' },
  { dir: 'dsh-wecom-app', channel: 'wecom-app' },
  { dir: 'dsh-weixin', channel: 'weixin' },
]

/** Read-only view of dsh-im's Session bindings. */
export class ImBindingDiscovery {
  private readonly home: string

  constructor(options: { home?: string } = {}) {
    this.home = options.home ?? resolveHibotHome()
  }

  /**
   * Find every IM chat currently mapped to one Session.
   * @param sessionId - EA Bot personal Session id.
   * @returns all matching channel/bot/conversation rows.
   */
  discover(sessionId: string): DiscoveredImBinding[] {
    const found: DiscoveredImBinding[] = []
    for (const { dir, channel } of CHANNELS) {
      const root = join(this.home, 'integrations', dir, 'bots')
      if (!existsSync(root)) continue
      let botDirs: string[]
      try {
        botDirs = readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name)
      } catch {
        continue
      }
      for (const imBotId of botDirs) {
        const statePath = join(root, imBotId, 'state.json')
        if (!existsSync(statePath)) continue
        try {
          const state = JSON.parse(readFileSync(statePath, 'utf8')) as { sessions?: Record<string, unknown> }
          for (const [conversationKey, value] of Object.entries(state.sessions ?? {})) {
            if (value === sessionId) found.push({ channel, imBotId, conversationKey })
          }
        } catch {
          // A half-written state file is treated as no binding, never as a crash.
        }
      }
    }
    return found.sort((a, b) => a.channel.localeCompare(b.channel) || a.imBotId.localeCompare(b.imBotId))
  }
}
