/** Project config icon rendered beside the shell's top-right sidebar control. */
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Project } from '@ea/shared'
import { projectsApi } from '../api.ts'
import { useApiData } from '../data.ts'
import { SettingsIcon } from '../icons.ts'
import { ProjectConfigDialog } from './ProjectConfigDialog.tsx'

/**
 * Portal the per-project config button into the shell header corner.
 * @param props - active project id, absent outside a project.
 * @returns portal content.
 */
export function ProjectHeaderConfig({ projectId }: { projectId: string | undefined }): ReactNode {
  const [target, setTarget] = useState<Element | null>(null)
  const [open, setOpen] = useState(false)
  const project = useApiData<Project | undefined>(
    projectId === undefined ? 'ea:header-config:none' : `ea:header-config:${projectId}`,
    () => (projectId === undefined ? Promise.resolve(undefined) : projectsApi.get(projectId)),
    { enabled: projectId !== undefined, cacheMs: 4_000 },
  )
  useEffect(() => {
    if (projectId === undefined) { setTarget(null); return }
    const find = (): Element | null => document.querySelector('[class*="headerCorner"]')
    setTarget(find())
    const observer = new MutationObserver(() => setTarget(find()))
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [projectId])
  useEffect(() => {
    if (projectId === undefined) return
    const suffix = '，主 Bot 会自动拆步并指派子 Bot，Enter 发送'
    const apply = (): void => {
      const input = document.querySelector<HTMLElement>('[data-composer-input]')
      if (input === null) return
      const original = input.getAttribute('data-placeholder') ?? ''
      if (original.endsWith(suffix)) return
      input.setAttribute('data-placeholder', `${original}${suffix}`)
      input.setAttribute('aria-label', `${original}${suffix}`)
    }
    apply()
    const timer = window.setTimeout(apply, 400)
    return () => window.clearTimeout(timer)
  }, [projectId])
  if (projectId === undefined || project.data === undefined || target === null) return null
  return createPortal(
    <>
      <button type="button" className="ea-icon-btn" aria-label="项目配置" title="项目配置" onClick={() => setOpen(true)}>
        <SettingsIcon size={15} />
      </button>
      <ProjectConfigDialog project={project.data} open={open} onClose={() => { setOpen(false); project.refresh() }} />
    </>,
    target,
  )
}
