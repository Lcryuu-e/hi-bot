#!/usr/bin/env node
/**
 * Collapse duplicate Attention records that predate per-call dedupe.
 *
 * attention.jsonl is an append log: every update writes a new row for the same
 * id. Older builds also created several records for one question call, which
 * showed up as repeated cards. This keeps the newest row per id, then the newest
 * record per question callId, and rewrites the file after a timestamped backup.
 */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const root = process.env.EA_DATA_DIR ?? join(homedir(), '.dsh', 'enterprise')
const path = join(root, 'attention.jsonl')

const rows = readFileSync(path, 'utf8').split('\n').filter(line => line.trim() !== '').map(line => JSON.parse(line))

/** Newest row wins per id; the log's own order is the write order. */
const byId = new Map()
for (const row of rows) {
  const current = byId.get(row.id)
  if (current === undefined || String(row.updatedAt ?? row.createdAt) >= String(current.updatedAt ?? current.createdAt)) {
    byId.set(row.id, row)
  }
}

/** One record per question call: keep the newest, retire the rest as duplicates. */
const byCall = new Map()
const collapsed = []
for (const row of byId.values()) {
  if (row.kind === 'decision' && row.callId !== undefined) {
    const current = byCall.get(row.callId)
    if (current !== undefined) {
      const keep = String(row.updatedAt ?? row.createdAt) >= String(current.updatedAt ?? current.createdAt) ? row : current
      const drop = keep === row ? current : row
      byCall.set(row.callId, keep)
      collapsed.push({ ...drop, status: 'cancelled', answer: '重复记录，已合并到 ' + keep.id })
      continue
    }
    byCall.set(row.callId, row)
  }
  collapsed.push(row)
}

const seen = new Set()
const final = collapsed.filter(row => {
  if (seen.has(row.id)) return false
  seen.add(row.id)
  return true
})

copyFileSync(path, path + '.bak-' + new Date().toISOString().replace(/[:.]/g, '-'))
writeFileSync(path, final.map(row => JSON.stringify(row)).join('\n') + '\n')
console.log(JSON.stringify({ before: rows.length, after: final.length, records: final.length, duplicates: rows.length - final.length }))
