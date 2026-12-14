/** Top-level project plan view, shown only for project Sessions. */
import type { ReactNode } from 'react'
import type { Task } from '@ea/shared'
import { botsApi, projectsApi } from '../api.ts'
import { useApiData } from '../data.ts'
import { EmptyState, Page, PageHeader } from '../components.ts'
import { ProjectPlanPanel } from './project-plan.tsx'

/** Render the project plan as a conversation view. */
export function ProjectPlanView({ sessionId }: { sessionId: string }): ReactNode {
  const links = useApiData('ea:project-plan-view:link', botsApi.sessionLinks, { cacheMs: 10_000, pollMs: 30_000 })
  const projectId = links.data?.find(link => link.sessionId === sessionId)?.projectId ?? undefined
  const tasks = useApiData<Task[]>(`ea:project-plan-view:tasks:${projectId ?? 'none'}`, () => projectId === undefined ? Promise.resolve([]) : projectsApi.tasks(projectId), { enabled: projectId !== undefined, cacheMs: 2_000, pollMs: 5_000 })
  if (projectId === undefined) {
    return (
      <Page className="ea-page-scroll">
        <PageHeader title="执行计划" subtitle="仅项目会话提供执行计划。" />
        <EmptyState title="当前不是项目会话" description="执行计划属于项目；个人会话没有项目计划。" />
      </Page>
    )
  }
  return (
    <Page className="ea-page-scroll">
      <PageHeader title="执行计划" subtitle="查看计划文档、阶段日期与验收方式。" />
      <ProjectPlanPanel projectId={projectId} tasks={tasks.data ?? []} />
    </Page>
  )
}
