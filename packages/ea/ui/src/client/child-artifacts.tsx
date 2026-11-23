/** Artifact strip for a delegated child Session, kept out of the main conversation. */
import type { ReactNode } from 'react'
import type { Delegation } from '@ea/shared'
import { artifactUrl, delegationsApi } from './api.ts'
import { useApiData } from './data.tsx'

/**
 * Show the artifacts recorded by the delegation that owns this child Session.
 * @param props - Child Session identity.
 * @returns artifact chips, or null when no artifact exists.
 */
export function ChildArtifactStrip({ sessionId }: { sessionId: string }): ReactNode {
  const rows = useApiData<Delegation[]>('ea:child-artifacts', () => delegationsApi.list(), { cacheMs: 2_000, pollMs: 4_000 })
  const all = (rows.data ?? []).filter(row => row.audience !== 'internal')
  const child = all.find(row => row.childSessionId === sessionId)
  const main = all
    .filter(row => row.parentSessionId === sessionId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const item = child ?? (main?.artifacts.length ? main : undefined)
  if (item === undefined || item.artifacts.length === 0) return null
  return (
    <div className="ea-child-artifacts" aria-label="任务产物">
      {item.artifacts.slice(0, 4).map(artifact => (
        <button
          type="button"
          className="ea-child-artifact"
          key={artifact.path ?? artifact.name}
          title={artifact.path ?? artifact.name}
          onClick={() => {
            if (artifact.path !== undefined) window.open(artifactUrl(artifact.path), '_blank', 'noopener,noreferrer')
          }}
        >
          <span aria-hidden="true">▤</span>
          {artifact.name}
        </button>
      ))}
      {item.artifacts.length > 4 ? <span className="ea-child-artifact-more">+{item.artifacts.length - 4}</span> : null}
    </div>
  )
}
