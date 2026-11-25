/**
 * Effective tool policy and approval floor: the role floor always wins, a Bot
 * may add denials or constrain itself to an allowlist.
 */
import { describe, expect, it } from 'vitest'
import { BotSchema, type Bot } from '@ea/shared'
import { approvalFloor, resolveToolPolicy } from '../src/services/policy.ts'

function bot(patch: Partial<Bot> = {}): Bot {
  return BotSchema.parse({
    id: 'bot_test',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    name: '测试',
    kind: 'worker',
    role: '工作 Bot',
    persona: '你是测试 Bot。',
    model: { provider: 'deepseek-official', model: 'deepseek-flash' },
    toolPolicy: { allow: '*', deny: [] },
    approvalPolicy: 'inherit',
    ...patch,
  })
}

describe('resolveToolPolicy', () => {
  it('keeps the worker floor and adds the Bot denials', () => {
    const policy = resolveToolPolicy(bot({ toolPolicy: { allow: '*', deny: ['write', 'bash'] } }))
    expect(policy.deny).toContain('task_create')
    expect(policy.deny).toContain('write')
    expect(policy.allow).toBeUndefined()
  })

  it('gives a lead the Router allowlist, not the general toolset', () => {
    const policy = resolveToolPolicy(bot({ kind: 'lead' }))
    expect(policy.deny).toContain('bash')
    expect(policy.deny).toContain('subagent')
    expect(policy.allow).toContain('bot_dispatch')
    expect(policy.allow).toContain('task_review')
    expect(policy.allow).toContain('dsh_im_return_file')
    expect(policy.allow).not.toContain('read')
    expect(policy.allow).not.toContain('task_complete')
  })

  it('removes personal delegation tools from a project-scoped lead', () => {
    const policy = resolveToolPolicy(bot({ kind: 'lead' }), true)
    expect(policy.deny).toContain('bot_dispatch')
    expect(policy.allow).not.toContain('bot_dispatch')
    expect(policy.allow).toContain('task_create')
    expect(policy.allow).toContain('task_review')
  })

  it('cannot widen the Router allowlist through Bot policy', () => {
    const policy = resolveToolPolicy(bot({ kind: 'lead', toolPolicy: { allow: ['bot_dispatch', 'read', 'bash'], deny: [] } }))
    expect(policy.allow).toEqual(['bot_dispatch'])
  })

  it('filters an allowlist through the floor', () => {
    const policy = resolveToolPolicy(bot({ toolPolicy: { allow: ['task_create', 'task_list'], deny: [] } }))
    expect(policy.allow).toEqual(['task_list'])
    expect(policy.deny).toContain('task_create')
  })
})

describe('approvalFloor', () => {
  const defaults = { approval: { minRiskForApproval: 'medium' as const } }

  it('maps strict, inherit and auto', () => {
    expect(approvalFloor(bot({ approvalPolicy: 'strict' }), defaults)).toBe('low')
    expect(approvalFloor(bot({ approvalPolicy: 'inherit' }), defaults)).toBe('medium')
    expect(approvalFloor(bot({ approvalPolicy: 'auto' }), defaults)).toBe('high')
  })

  it('follows a changed workspace threshold for inherit', () => {
    expect(approvalFloor(bot({ approvalPolicy: 'inherit' }), { approval: { minRiskForApproval: 'high' } })).toBe('high')
  })
})
