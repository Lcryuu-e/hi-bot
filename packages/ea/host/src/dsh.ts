/**
 * Minimal structural types for the DSH host seams this plugin uses.
 *
 * The runtime is pinned to DSH 0.2.2-rc.1. These are intentionally narrow
 * structural interfaces (rather than imports from the DSH monorepo) so the
 * plugin bundle stays self-contained and upgrades touch this file only.
 * See docs/subsystems/*.md in deepseek-harness for the authoritative contracts.
 */

export type Disposer = () => void

export interface TextBlock {
  type: 'text'
  text: string
}

export type ContentBlock = TextBlock | { type: string; [key: string]: unknown }

export interface MessageSource {
  kind: string
  [key: string]: unknown
}

export interface UserMessageInput {
  id?: string
  role?: 'user'
  content: ContentBlock[]
  source: MessageSource
}

export interface SessionHeaderLike {
  id?: string
  cwd?: string
  title?: string
  createdAt?: string
}

export interface SessionLike {
  id: string
  header?: SessionHeaderLike
  events?: readonly unknown[]
  /** Commit one ignorable plugin record; absent on a stub Session. */
  append?: (type: string, data: unknown) => unknown
}

export type AgentStatusLike = 'idle' | 'running'

export interface AgentLike {
  id?: string
  session: SessionLike
  status?: AgentStatusLike
  ctx?: unknown
  model?: {
    current?: () => { provider?: string; model?: string; reasoningEffort?: string } | undefined
    select?: (choice: { provider: string; model: string; reasoningEffort?: string }) => void
  }
  followup?: (input: UserMessageInput) => Promise<unknown> | unknown
  steer?: (input: UserMessageInput) => Promise<unknown> | unknown
  inject?: (input: UserMessageInput) => Promise<unknown> | unknown
  cancel?: (cause: { kind: string; [key: string]: unknown }, options?: { keepInbox?: boolean }) => void
  whenIdle?: () => Promise<void>
}

export interface AgentHandleLike {
  agent: AgentLike
  dispose: () => Promise<void>
}

export interface CreateAgentOptionsLike {
  sessionId: string
  meta?: {
    cwd?: string
    parentSession?: string
    isSeeded?: boolean
    origin?: 'subagent'
    delegationDepth?: number
    agentPreset?: string
  }
  agentOptions?: {
    provider: string
    model: string
    reasoningEffort?: string
    maxTokens?: number
  }
  setup?: (agentCtx: unknown, agent: AgentLike) => void | Promise<void> | ((...args: never[]) => void)
}

export interface ResumeAgentOptionsLike {
  resumeSessionId: string
  agentOptions?: CreateAgentOptionsLike['agentOptions']
  setup?: CreateAgentOptionsLike['setup']
}

export interface ToolRunContextLike {
  agent?: AgentLike
  signal?: AbortSignal
  callId?: string
  deferContext?: (message: UserMessageInput) => void
  [key: string]: unknown
}

export interface ToolDefinitionLike {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: {
    schema: Record<string, unknown>
    render: (args: unknown, value: unknown) => ContentBlock[]
    presentationMeta?: (args: unknown, value: unknown) => unknown
  }
  execute: (args: unknown, exec: ToolRunContextLike) => Promise<unknown>
  timeoutMs?: number
  isConcurrencySafe?: (args: unknown) => boolean
  presentCall?: (args: unknown) => unknown
  presentResult?: (args: unknown, result: unknown) => unknown
}

export interface ToolsLike {
  register: (definition: ToolDefinitionLike, options?: { when?: (ctx: unknown) => boolean | Promise<boolean> }) => Disposer
  restrict?: (filter: { allow?: readonly string[]; deny?: readonly string[] }) => Disposer
  guard?: (guard: (exec: unknown) => string | undefined) => Disposer
  get?: (name: string, scope?: unknown) => ToolDefinitionLike | undefined
}

export interface PromptSectionLike {
  name: string
  order?: number
  text: string | (() => string)
  /** Optional template variables resolved by DSH. */
  [key: string]: unknown
}

export interface SystemPromptLike {
  section: (section: PromptSectionLike) => Disposer
  context?: (context: { name: string; order?: number; text: string | (() => string) }) => Disposer
  variable?: (name: string, provider: () => string | undefined) => Disposer
}

export interface AgentPresetLike {
  id: string
  name?: string
  description?: string
  order?: number
  plugins: unknown[]
}

export interface WorkspaceLike {
  id: string
  title: string
  path?: string
  directory?: string
  setTitle?: (title: string) => Promise<void>
  attachSession?: (sessionId: string) => Promise<void>
  sessionIds?: readonly string[]
}

export interface WorkspaceRegistryLike {
  create: (path: string, title?: string) => Promise<WorkspaceLike>
  list?: () => WorkspaceLike[]
  get?: (id: string) => WorkspaceLike | undefined
}

export interface HttpRequestLike {
  method?: string
  url?: string
  headers: Record<string, string | string[] | undefined>
}

export interface HttpResponseLike {
  statusCode: number
  setHeader: (name: string, value: string) => void
  end: (body?: string | Buffer) => void
  writeHead?: (status: number, headers?: Record<string, string>) => void
}

export interface WebServerLike {
  register: (route: {
    kind: 'prefix'
    path: string
    handler: (req: HttpRequestLike, res: HttpResponseLike) => void | Promise<void>
  }) => Disposer
}

export interface CordisContextLike {
  tools: ToolsLike
  agents: {
    get: (sessionId: string) => AgentLike | undefined
    list?: () => AgentLike[]
    create: (options: CreateAgentOptionsLike) => Promise<AgentHandleLike>
    resume: (options: ResumeAgentOptionsLike) => Promise<AgentHandleLike>
  }
  sessions?: unknown
  systemPrompt?: SystemPromptLike
  workspaceRegistry?: WorkspaceRegistryLike
  webServer?: WebServerLike
  schedule?: {
    create: (request: Record<string, unknown>, actorSessionId?: string, signal?: AbortSignal) => Promise<unknown>
    edit?: (request: Record<string, unknown>, actorSessionId?: string, signal?: AbortSignal) => Promise<unknown>
    list?: (request: Record<string, unknown>) => Promise<unknown>
    view?: (request: Record<string, unknown>) => Promise<unknown>
    run?: (request: Record<string, unknown>) => Promise<unknown>
  }
  get?: (name: string) => unknown
  inject?: (deps: string[], callback: (scoped: CordisContextLike) => void) => unknown
  effect?: (fn: () => Disposer | void, label?: string) => void
  logger?: ((name: string) => { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void }) | { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void }
  on?: (event: string, listener: (...args: unknown[]) => unknown) => Disposer
  emit?: (event: string, ...args: unknown[]) => void
  waterfall?: (...args: unknown[]) => Promise<unknown>
  [key: string]: unknown
}

export function getLogger(ctx: CordisContextLike): { info: (...a: unknown[]) => void; warn: (...a: unknown[]) => void; error: (...a: unknown[]) => void } {
  const logger = ctx.logger
  if (typeof logger === 'function') {
    return (logger as (name: string) => ReturnType<typeof getLogger>)('ea-host') ?? console
  }
  if (logger && typeof (logger as { info?: unknown }).info === 'function') {
    return logger as ReturnType<typeof getLogger>
  }
  return console
}

export interface ToolRegistration {
  name: string
  description: string
  parameters: Record<string, unknown>
  execute: (args: Record<string, unknown>, exec: ToolRunContextLike) => Promise<Record<string, unknown>>
  timeoutMs?: number
  isConcurrencySafe?: boolean
}

/** Build a DSH ToolDefinition without importing DSH runtime code. */
export function defineEaTool(reg: ToolRegistration): ToolDefinitionLike {
  return {
    name: reg.name,
    description: reg.description,
    parameters: reg.parameters,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, value: unknown): ContentBlock[] => [
        { type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) },
      ],
    },
    execute: async (args: unknown, exec: ToolRunContextLike) => {
      const value = await reg.execute((args ?? {}) as Record<string, unknown>, exec)
      // DSH persists and validates tool results as lossless JSON. Domain
      // objects legitimately carry optional properties; strip undefined
      // members (and non-JSON values) before handing the value to the runtime.
      try {
        return JSON.parse(JSON.stringify(value ?? null))
      } catch {
        return { ok: false, error: { code: 'EA_OUTPUT_NOT_JSON', message: 'Tool output was not lossless JSON' } }
      }
    },
    ...(reg.timeoutMs ? { timeoutMs: reg.timeoutMs } : {}),
    ...(reg.isConcurrencySafe !== undefined ? { isConcurrencySafe: () => reg.isConcurrencySafe === true } : {}),
  }
}
