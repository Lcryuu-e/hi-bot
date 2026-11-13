/**
 * Session-header context menu rows for the product.
 *
 * The header itself stays the shell's: these two actions are occasional, so
 * they live in the header's menu instead of taking permanent header space.
 * @module @deepseek-ai/dsh-ea-ui/client/session/sessionMenu
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ContextMenuTargetMap, MenuAction } from '@deepseek-ai/dsh-client-ui-context-menu/client'
import { botsApi } from '../api.ts'
import type { LinkIndex } from './links.ts'

/** What the menu rows need to act. */
export interface SessionMenuDeps {
  /** Link table the registry observes. */
  readonly links: LinkIndex
  /** Open one Session in the conversation column. */
  readonly openSession: (sessionId: string) => void
  /** Open one project's page. */
  readonly openProjectPage: (projectId: string) => void
}

/**
 * Register the product's Session-header menu rows.
 * @param ctx - client context.
 * @param deps - link table and navigation callbacks.
 */
export function registerSessionMenus(ctx: ClientContext, deps: SessionMenuDeps): void {
  const resolve = ({ sessionId }: ContextMenuTargetMap['sessionHeader']): readonly MenuAction[] => {
    const link = deps.links.find(sessionId)
    if (link === undefined) return []
    const actions: MenuAction[] = []
    if (link.kind === 'personal') {
      actions.push({
        id: 'ea-new-topic',
        label: '新话题',
        run: async () => {
          const result = await botsApi.newTopic(link.botId, sessionId)
          deps.openSession(result.sessionId)
        },
      })
    }
    if (link.projectId !== undefined && link.projectId !== null) {
      const projectId = link.projectId
      actions.push({
        id: 'ea-project-detail',
        label: '项目详情',
        separatorBefore: true,
        run: () => { deps.openProjectPage(projectId) },
      })
    }
    return actions
  }
  ctx.effect(() => ctx.contextMenus.register({
    id: 'ea.session',
    target: 'sessionHeader',
    order: 400,
    observe: () => [deps.links],
    resolve,
  }), 'ea-ui: session header menu')
}
