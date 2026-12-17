/**
 * Data layer for the product UI: a tiny fetch-resource hook with snapshot
 * caching, visible-tab polling and demo-data degradation, plus the shared DSH
 * client context (used by the bot cards to open a personal session).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { getHealth, isMissingEndpoint, errorText, type HealthResponse } from './api.ts'
import type { ClientContext } from './dsh-client.ts'
import { openSession } from './dsh-client.ts'

/* ------------------------------------------------------------------ */
/* snapshot cache                                                      */
/* ------------------------------------------------------------------ */

interface CacheEntry {
  data: unknown
  at: number
}

const cache = new Map<string, CacheEntry>()
const invalidationListeners = new Set<(key: string | RegExp) => void>()
const DEFAULT_CACHE_MS = 8_000

function cacheGet<T>(key: string, maxAgeMs: number): T | undefined {
  const entry = cache.get(key)
  if (!entry) return undefined
  if (Date.now() - entry.at > maxAgeMs) return undefined
  return entry.data as T
}

function cacheSet(key: string, data: unknown): void {
  cache.set(key, { data, at: Date.now() })
}

/** Drop one cached resource so the next mount refetches (used after writes). */
export function invalidate(key: string | RegExp): void {
  if (typeof key === 'string') {
    cache.delete(key)
  } else {
    for (const existing of [...cache.keys()]) {
      if (key.test(existing)) cache.delete(existing)
    }
  }
  for (const listener of [...invalidationListeners]) listener(key)
}

/* ------------------------------------------------------------------ */
/* useApiData                                                          */
/* ------------------------------------------------------------------ */

export interface ResourceOptions<T> {
  /** Demo data used when the host route is missing / unreachable. */
  mock?: T | (() => T)
  /** Poll while the document is visible. */
  pollMs?: number
  /** Snapshot cache max age in ms (0 disables reads). */
  cacheMs?: number
  enabled?: boolean
}

export interface ResourceState<T> {
  data?: T
  loading: boolean
  /** True when `data` is demo data because the host route failed. */
  degraded: boolean
  error?: string
  refresh: () => void
  setData: (next: T | ((previous: T | undefined) => T | undefined)) => void
}

function materialize<T>(mock: T | (() => T) | undefined): T | undefined {
  if (mock === undefined) return undefined
  return typeof mock === 'function' ? (mock as () => T)() : mock
}

export function useApiData<T>(
  key: string,
  loader: () => Promise<T>,
  options: ResourceOptions<T> = {},
): ResourceState<T> {
  const loaderRef = useRef(loader)
  loaderRef.current = loader
  const optionsRef = useRef(options)
  optionsRef.current = options
  const aliveRef = useRef(true)
  const [nonce, setNonce] = useState(0)
  const [state, setState] = useState<{ data?: T; loading: boolean; degraded: boolean; error?: string }>(() => {
    const cached = (options.cacheMs ?? DEFAULT_CACHE_MS) > 0 ? cacheGet<T>(key, options.cacheMs ?? DEFAULT_CACHE_MS) : undefined
    return { data: cached, loading: options.enabled !== false && cached === undefined, degraded: false }
  })

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  useEffect(() => {
    const onInvalidate = (changed: string | RegExp): void => {
      const matches = typeof changed === 'string' ? changed === key : changed.test(key)
      if (matches) setNonce(value => value + 1)
    }
    invalidationListeners.add(onInvalidate)
    return () => { invalidationListeners.delete(onInvalidate) }
  }, [key])

  useEffect(() => {
    if (options.enabled === false) {
      setState(prev => ({ ...prev, loading: false }))
      return
    }
    let cancelled = false
    const cacheMs = optionsRef.current.cacheMs ?? DEFAULT_CACHE_MS
    const cached = cacheMs > 0 ? cacheGet<T>(key, cacheMs) : undefined
    if (cached !== undefined) {
      setState({ data: cached, loading: false, degraded: false })
    } else {
      setState(prev => ({ ...prev, loading: true }))
    }

    const run = async (showLoading: boolean) => {
      if (showLoading) setState(prev => ({ ...prev, loading: true }))
      try {
        const data = await loaderRef.current()
        if (cancelled || !aliveRef.current) return
        cacheSet(key, data)
        setState({ data, loading: false, degraded: false })
      } catch (cause) {
        if (cancelled || !aliveRef.current) return
        const message = errorText(cause)
        const fallback = materialize(optionsRef.current.mock)
        if (fallback !== undefined) {
          setState({ data: fallback, loading: false, degraded: true, error: message })
          return
        }
        // Keep the last snapshot visible: a poll failure must not blank the page.
        setState(prev => ({ data: prev.data, loading: false, degraded: false, error: message }))
      }
    }

    void run(cached === undefined)

    let timer: ReturnType<typeof setInterval> | undefined
    if (options.pollMs && options.pollMs > 0) {
      timer = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
        void run(false)
      }, options.pollMs)
    }

    return () => {
      cancelled = true
      if (timer) clearInterval(timer)
    }
  }, [key, nonce, options.enabled, options.pollMs])

  const refresh = useCallback(() => {
    if ((optionsRef.current.cacheMs ?? DEFAULT_CACHE_MS) > 0) cache.delete(key)
    setNonce(value => value + 1)
  }, [key])

  const setData = useCallback((next: T | ((previous: T | undefined) => T | undefined)) => {
    setState((prev) => {
      const data = typeof next === 'function' ? (next as (previous: T | undefined) => T | undefined)(prev.data) : next
      if (data !== undefined) cacheSet(key, data)
      return { data, loading: false, degraded: false }
    })
  }, [key])

  return { ...state, refresh, setData }
}

/* ------------------------------------------------------------------ */
/* mutations                                                           */
/* ------------------------------------------------------------------ */

export function useMutate() {
  const [pending, setPending] = useState<string | null>(null)

  const run = useCallback(
    async <T,>(
      label: string,
      action: () => Promise<T>,
      handlers?: { onSuccess?: (result: T) => void; onError?: (message: string) => void },
    ): Promise<T | undefined> => {
      setPending(label)
      try {
        const result = await action()
        handlers?.onSuccess?.(result)
        return result
      } catch (cause) {
        const message = errorText(cause)
        handlers?.onError?.(message)
        return undefined
      } finally {
        setPending(null)
      }
    },
    [],
  )

  return { pending, run }
}

/* ------------------------------------------------------------------ */
/* health                                                              */
/* ------------------------------------------------------------------ */

export interface HealthState {
  health?: HealthResponse
  loading: boolean
  error?: string
  refresh: () => void
}

export function useHostHealth(): HealthState {
  const resource = useApiData<HealthResponse>('host:health', getHealth, { pollMs: 30_000, cacheMs: 3_000 })
  return { health: resource.data, loading: resource.loading, error: resource.error, refresh: resource.refresh }
}

/* ------------------------------------------------------------------ */
/* DSH client context                                                  */
/* ------------------------------------------------------------------ */

const DshContext = createContext<ClientContext | undefined>(undefined)

export function DshProvider({ ctx, children }: { ctx: ClientContext; children: ReactNode }): ReactNode {
  return <DshContext.Provider value={ctx}>{children}</DshContext.Provider>
}

export function useDsh(): ClientContext | undefined {
  return useContext(DshContext)
}

/** Open the bot's personal DSH conversation; returns an error string on failure. */
export async function openBotConversation(ctx: ClientContext | undefined, botId: string, api: {
  openPersonalSession: (id: string) => Promise<{ sessionId: string }>
}): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!ctx) return { ok: false, message: 'DSH 客户端上下文不可用，无法打开会话' }
  let sessionId: string | undefined
  try {
    const response = await api.openPersonalSession(botId)
    sessionId = response.sessionId
  } catch (cause) {
    if (!isMissingEndpoint(cause)) return { ok: false, message: errorText(cause) }
    return { ok: false, message: 'Host 尚未提供 Bot 个人会话接口（POST /api/bots/:id/session），请等待 Host 接入后再试。' }
  }
  if (!sessionId) return { ok: false, message: 'Host 返回的 sessionId 为空' }
  try {
    openSession(ctx, sessionId)
  } catch (cause) {
    return { ok: false, message: `打开会话失败：${errorText(cause)}` }
  }
  return { ok: true }
}

/* ------------------------------------------------------------------ */
/* formatting                                                          */
/* ------------------------------------------------------------------ */

export function relativeTime(iso?: string): string {
  if (!iso) return '—'
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return iso
  const diff = Date.now() - time
  const abs = Math.abs(diff)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  const suffix = diff >= 0 ? '前' : '后'
  if (abs < minute) return '刚刚'
  if (abs < hour) return `${Math.round(abs / minute)} 分钟${suffix}`
  if (abs < day) return `${Math.round(abs / hour)} 小时${suffix}`
  if (abs < 30 * day) return `${Math.round(abs / day)} 天${suffix}`
  return new Date(time).toLocaleDateString('zh-CN')
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—'
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return iso
  return new Date(time).toLocaleString('zh-CN', { hour12: false })
}

export function shortTime(iso?: string): string {
  if (!iso) return '—'
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return iso
  return new Date(time).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function shortId(id?: string): string {
  if (!id) return '—'
  return id.length > 14 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id
}

export function formatDuration(seconds?: number): string {
  if (seconds === undefined || Number.isNaN(seconds)) return '—'
  if (seconds < 60) return `${Math.round(seconds)} 秒`
  if (seconds < 3600) return `${Math.round(seconds / 60)} 分钟`
  if (seconds < 86_400) return `${(seconds / 3600).toFixed(1)} 小时`
  return `${(seconds / 86_400).toFixed(1)} 天`
}

export function downloadJson(filename: string, value: unknown): void {
  if (typeof document === 'undefined') return
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const desktop = (window as Window & {
    dshDesktop?: { fileActions?: { save: (input: { url: string; name?: string; mediaType?: string; mode: 'download' | 'saveAs' }) => Promise<unknown> } }
  }).dshDesktop?.fileActions
  if (desktop !== undefined) {
    void desktop.save({ url, name: filename, mediaType: 'application/json', mode: 'download' })
      .catch((cause: unknown) => { window.alert(cause instanceof Error ? cause.message : '导出失败，请重试。') })
      .finally(() => { URL.revokeObjectURL(url) })
    return
  }
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
