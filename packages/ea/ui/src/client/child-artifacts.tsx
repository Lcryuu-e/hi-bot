/** Artifact strip for a delegated child Session, kept out of the main conversation. */
import type { ReactNode } from 'react'
import type { Delegation } from '@ea/shared'
import { delegationsApi } from './api.ts'
import { useApiData } from './data.tsx'

/**
 * Show the artifacts recorded by the delegation that owns this child Session.
 * @param props - Child Session identity.
 * @returns artifact chips, or null when no artifact exists.
 */
export function ChildArtifactStrip({ sessionId }: { sessionId: string }): ReactNode {
  const rows = useApiData<Delegation[]>('ea:child-artifacts', () => delegationsApi.list(), { cacheMs: 2_000, pollMs: 4_000 })
  const item = (rows.data ?? []).find(row => row.childSessionId === sessionId)
  if (item === undefined || item.artifacts.length === 0) return null
  return (
    <div className="ea-child-artifacts" aria-label="任务产物">
      {item.artifacts.slice(0, 4).map(artifact => (
        <span className="ea-child-artifact" key={artifact.path ?? artifact.name} title={artifact.path ?? artifact.name}>
          <span aria-hidden="true">▤</span>
          {artifact.name}
        </span>
      ))}
      {item.artifacts.length > 4 ? <span className="ea-child-artifact-more">+{item.artifacts.length - 4}</span> : null}
    </div>
  )
}
