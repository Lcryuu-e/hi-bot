/** A timed-out question is retired; it cannot be answered after its call settles. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createStore } from '../src/store.ts'
import { AgentOrchestrator } from '../src/services/agents.ts'

const roots: string[] = []

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

type Handler = (first: unknown, second?: unknown) => unknown

function setup(): {
  orchestrator: AgentOrchestrator
  handlers: Map<string, Handler>
  settled: string[]
} {
  const root = mkdtempSync(join(tmpdir(), 'ea-question-'))
  roots.push(root)
  const store = createStore(root)
  const handlers = new Map<string, Handler>()
  const ctx = {
    on: (name: string, handler: Handler) => { handlers.set(name, handler) },
    get: () => undefined,
  }
  const orchestrator = new AgentOrchestrator({
    ctx: ctx as never,
    store,
    memory: {} as never,
    log: () => {},
  })
  const settled: string[] = []
  orchestrator.setQuestionMirror(() => ({ id: 'attn-test', settle: (answer) => { settled.push(answer) } }))
  orchestrator.installEventHooks()
  return { orchestrator, handlers, settled }
}

/** Ask through the installed waterfall, as the Host does for one call. */
async function ask(
  handlers: Map<string, Handler>,
  sessionId: string,
  callId: string,
  next: () => Promise<unknown>,
): Promise<unknown> {
  const handler = handlers.get('user-questions/request')
  if (handler === undefined) throw new Error('question waterfall is not installed')
  return handler({ questions: [{ id: 'q1' }], wait: { callId }, agent: { session: { id: sessionId } } }, next)
}

function timeoutError(): Error & { code: string } {
  return Object.assign(new Error('ask_user_question timed out'), { code: 'ASK_TIMED_OUT' })
}

describe('question lifecycle', () => {
  it('reports the timeout and closes the wait', async () => {
    const { orchestrator, handlers, settled } = setup()
    const timedOut: string[] = []
    orchestrator.setQuestionTimedOutHandler((sessionId, callId) => { timedOut.push(sessionId + ':' + callId) })
    await expect(ask(handlers, 's1', 'call_1', () => Promise.reject(timeoutError()))).rejects.toThrow()
    expect(settled).toEqual([])
    expect(timedOut).toEqual(['s1:call_1'])
    expect(orchestrator.hasPendingQuestion('s1', 'call_1')).toBe(false)
    expect(orchestrator.hasAnswerableQuestion('s1', 'call_1')).toBe(false)
  })

  it('does not resurrect a timed-out question when the pending tool result lands', async () => {
    const { orchestrator, handlers } = setup()
    await expect(ask(handlers, 's1', 'call_1', () => Promise.reject(timeoutError()))).rejects.toThrow()
    const onSession = handlers.get('session/event')
    onSession?.({ id: 's1' }, { type: 'tool/result', data: { toolCallId: 'call_1' } })
    expect(orchestrator.hasPendingQuestion('s1', 'call_1')).toBe(false)
  })

  it('closes a timed-out question when its late reply arrives', async () => {
    const { orchestrator, handlers } = setup()
    await expect(ask(handlers, 's1', 'call_1', () => Promise.reject(timeoutError()))).rejects.toThrow()
    let replied: string[] | undefined
    orchestrator.setQuestionRepliedHandler((sessionId, callId) => { replied = [sessionId, callId] })
    const onSession = handlers.get('session/event')
    onSession?.({ id: 's1' }, {
      type: 'user/message',
      data: { role: 'user', source: { kind: 'user-question-reply', callId: 'call_1', outcome: 'answered' } },
    })
    expect(replied).toEqual(['s1', 'call_1'])
    expect(orchestrator.hasAnswerableQuestion('s1', 'call_1')).toBe(false)
  })

  it('lets the next queued user message retire a continued question', async () => {
    const { orchestrator, handlers } = setup()
    await expect(ask(handlers, 's1', 'call_1', () => Promise.reject(timeoutError()))).rejects.toThrow()
    expect(orchestrator.hasPendingQuestion('s1', 'call_1')).toBe(false)
    expect(orchestrator.hasAnswerableQuestion('s1', 'call_1')).toBe(false)
    let retired: string | undefined
    orchestrator.setNewUserTurnHandler((sessionId) => { retired = sessionId })
    const onSession = handlers.get('session/event')
    onSession?.({ id: 's1' }, {
      type: 'agent/inbox/spliced',
      data: { target: 'next-turn', inserted: [{ source: { kind: 'user' } }] },
    })
    expect(retired).toBe('s1')
  })

  it('clears the blocking state when the tool result reports pending', async () => {
    const { orchestrator, handlers } = setup()
    await expect(ask(handlers, 's1', 'call_1', () => Promise.reject(timeoutError()))).rejects.toThrow()
    // Simulate the tool/call hook having re-registered the call while the
    // pending result lands: the continued state must win.
    const onSession = handlers.get('session/event')
    onSession?.({ id: 's1' }, {
      type: 'tool/result',
      data: {
        toolCallId: 'call_1',
        message: { content: [{ type: 'text', text: JSON.stringify({ pending: true, callId: 'call_1' }) }] },
      },
    })
    expect(orchestrator.hasPendingQuestion('s1', 'call_1')).toBe(false)
    expect(orchestrator.hasAnswerableQuestion('s1', 'call_1')).toBe(false)
  })

  it('reads the tool envelope so a pending result still clears the wait', async () => {
    const { orchestrator, handlers } = setup()
    const onSession = handlers.get('session/event')
    onSession?.({ id: 's1' }, { type: 'tool/call', data: { name: 'ask_user_question', callId: 'call_env', arguments: '{"questions":[]}' } })
    expect(orchestrator.hasPendingQuestion('s1', 'call_env')).toBe(true)
    onSession?.({ id: 's1' }, {
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'call_env',
          content: [{ type: 'text', text: JSON.stringify({ ok: true, data: { pending: true, callId: 'call_env' } }) }],
        },
      },
    })
    expect(orchestrator.hasPendingQuestion('s1', 'call_env')).toBe(false)
    expect(orchestrator.hasAnswerableQuestion('s1', 'call_env')).toBe(false)
  })

  it('closes the record when the tool result carries a real answer', async () => {
    const { orchestrator, handlers } = setup()
    let resolved: string | undefined
    orchestrator.setQuestionResolvedHandler((sessionId, callId, answer) => { resolved = sessionId + ':' + callId + ':' + answer })
    const onSession = handlers.get('session/event')
    // The call is tracked from its tool/call event, as it is in a real turn.
    onSession?.({ id: 's1' }, { type: 'tool/call', data: { name: 'ask_user_question', callId: 'call_1', arguments: '{"questions":[]}' } })
    onSession?.({ id: 's1' }, {
      type: 'tool/result',
      data: {
        toolCallId: 'call_1',
        message: { content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'q1', selected: ['G'] }] }) }] },
      },
    })
    expect(resolved).toBe('s1:call_1:q1：G')
    expect(orchestrator.hasAnswerableQuestion('s1', 'call_1')).toBe(false)
  })

  it('treats a drive-by message as a superseded question, not an answer', () => {
    const { orchestrator, handlers } = setup()
    // A blocking question card owns the composer: with no newer user message,
    // text submitted in the card is its answer, even if it reads like a task.
    expect(orchestrator.isSupersededAnswer('s1', { answers: [{ id: 'q1', selected: [], custom: '请立即做另一件事' }] })).toBe(false)
    const onSession = handlers.get('session/event')
    onSession?.({ id: 's1' }, { type: 'user/message', data: { role: 'user', content: [{ type: 'text', text: '现在时间' }], source: { kind: 'user' } } })
    // The native card forwards that message as a free-text answer.
    expect(orchestrator.isSupersededAnswer('s1', { answers: [{ id: 'q1', selected: [], custom: '现在时间' }] })).toBe(true)
    // A real option choice is never superseded.
    expect(orchestrator.isSupersededAnswer('s1', { answers: [{ id: 'q1', selected: ['A'] }] })).toBe(false)
    // Unrelated text is a genuine custom answer.
    expect(orchestrator.isSupersededAnswer('s1', { answers: [{ id: 'q1', selected: [], custom: '用一个完全不同的回答' }] })).toBe(false)
  })

  it('retires a timed-out question instead of keeping it answerable', () => {
    const { orchestrator, handlers } = setup()
    const onSession = handlers.get('session/event')
    const timedOut: string[] = []
    orchestrator.setQuestionTimedOutHandler((sessionId, callId) => { timedOut.push(sessionId + ':' + callId) })
    onSession?.({ id: 's1' }, { type: 'tool/call', data: { name: 'ask_user_question', callId: 'call_to', arguments: '{"questions":[]}' } })
    onSession?.({ id: 's1' }, {
      type: 'tool/result',
      data: { message: { toolCallId: 'call_to', content: [{ type: 'text', text: JSON.stringify({ ok: true, data: { pending: true, callId: 'call_to' } }) }] } },
    })
    expect(timedOut).toEqual(['s1:call_to'])
    // A late answer must not look possible any more.
    expect(orchestrator.hasAnswerableQuestion('s1', 'call_to')).toBe(false)
    expect(orchestrator.hasPendingQuestion('s1', 'call_to')).toBe(false)
  })

  it('settles a real answer and a cancelled wait', async () => {
    const { orchestrator, handlers, settled } = setup()
    const answer = await ask(handlers, 's1', 'call_1', () => Promise.resolve({ answers: [{ id: 'q1', selected: ['A'] }] }))
    expect(answer).toMatchObject({ answers: [{ id: 'q1', selected: ['A'] }] })
    expect(settled).toEqual(['q1：A'])
    expect(orchestrator.hasAnswerableQuestion('s1', 'call_1')).toBe(false)

    const aborted = Object.assign(new Error('aborted'), { code: 'ASK_ABORTED' })
    await expect(ask(handlers, 's1', 'call_2', () => Promise.reject(aborted))).rejects.toThrow()
    expect(settled).toEqual(['q1：A', '（提问已取消）'])
    expect(orchestrator.hasAnswerableQuestion('s1', 'call_2')).toBe(false)
  })
})
