/** Explicit Bot fixtures for tests that exercise worker-scoped behavior. */
import { BotSchema, type Bot } from '@ea/shared'
import { nowIso, type EnterpriseStore } from '../src/store.ts'

/**
 * Insert one enabled worker Bot under an id chosen by the test.
 * @param store - temporary store to mutate.
 * @param id - stable id used by fixture session links.
 * @param name - display name used by assertions and handoffs.
 * @returns the inserted Bot.
 */
export function addTestWorker(store: EnterpriseStore, id: string, name = '测试工作 Bot'): Bot {
  const at = nowIso()
  return store.importBot(BotSchema.parse({
    id,
    name,
    kind: 'worker',
    role: '工作 Bot · 测试岗位',
    persona: '你是测试用的工作 Bot。',
    model: { provider: 'deepseek-account', model: 'deepseek-flash' },
    toolPolicy: { allow: '*', deny: [] },
    createdAt: at,
    updatedAt: at,
  }))
}
