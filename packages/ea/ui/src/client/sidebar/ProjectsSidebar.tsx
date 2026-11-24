/** Project browser occupying the sidebar while the Projects rail is active. */
import type { ReactNode } from 'react'
import type { Project } from '@ea/shared'
import { projectsApi } from '../api.ts'
import { useApiData } from '../data.ts'

/**
 * List projects and open one without relying on the native Workspace tree.
 * @param props - project click callback.
 * @returns project list.
 */
export function ProjectsSidebar({ onOpenProject }: { onOpenProject: (projectId: string) => void }): ReactNode {
  const projects = useApiData<Project[]>('ea:sidebar-projects', projectsApi.list, { cacheMs: 5_000, pollMs: 10_000 })
  const rows = projects.data ?? []
  return (
    <div className="ea-side ea-project-side">
      <div className="ea-side-label">项目</div>
      {rows.length === 0 ? <div className="ea-side-empty">还没有项目</div> : null}
      {rows.map(project => (
        <button type="button" className="ea-project-side-row" key={project.id} onClick={() => onOpenProject(project.id)}>
          <span className="ea-project-side-dot" data-status={project.status} aria-hidden="true" />
          <span className="ea-project-side-body">
            <span className="ea-side-row-title">{project.name}</span>
            <span className="ea-side-row-sub">{project.status === 'active' ? '进行中' : project.status === 'planning' ? '规划中' : project.status}</span>
          </span>
          <span className="ea-project-side-count">{project.memberBotIds.length}</span>
        </button>
      ))}
    </div>
  )
}
