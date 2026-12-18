/** Enterprise list APIs must not silently stop at the first server page. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { attentionApi, auditApi } from '../src/client/api.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

describe('enterprise list pagination', () => {
  it('loads every attention page and preserves filters', async () => {
    const calls: URL[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input), 'http://localhost')
      calls.push(url)
      const offset = Number(url.searchParams.get('offset') ?? '0')
      return jsonResponse(offset === 0
        ? { items: [{ id: 'a' }, { id: 'b' }], hasMore: true }
        : { items: [{ id: 'c' }], hasMore: false })
    }))

    const rows = await attentionApi.list({ projectId: 'p1', status: 'open' })

    expect(rows.map(row => row.id)).toEqual(['a', 'b', 'c'])
    expect(calls).toHaveLength(2)
    expect(calls[0]!.pathname).toBe('/enterprise/api/attention')
    expect(calls[0]!.searchParams.get('limit')).toBe('1000')
    expect(calls[0]!.searchParams.get('projectId')).toBe('p1')
    expect(calls[0]!.searchParams.get('status')).toBe('open')
    expect(calls[1]!.searchParams.get('offset')).toBe('2')
  })

  it('honours an explicit audit total limit without requesting another page', async () => {
    const calls: URL[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input), 'http://localhost')
      calls.push(url)
      const limit = Number(url.searchParams.get('limit') ?? '0')
      return jsonResponse({
        items: Array.from({ length: limit }, (_, index) => ({ id: `row-${index}` })),
        hasMore: true,
      })
    }))

    const rows = await auditApi.list({ limit: 3 })

    expect(rows).toHaveLength(3)
    expect(calls).toHaveLength(1)
    expect(calls[0]!.searchParams.get('limit')).toBe('3')
    expect(calls[0]!.searchParams.get('offset')).toBe('0')
  })
})
