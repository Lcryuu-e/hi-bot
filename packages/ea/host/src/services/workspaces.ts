/**
 * Per-task execution directories.
 *
 * Project tasks may edit files concurrently. Give each one a worktree when the
 * project is a git repository, otherwise a private task directory. Shared
 * project documents are copied in so a Worker still sees PROJECT.md/MEMORY.md.
 * A preparation failure is explicit: callers must not silently fall back to the
 * shared project directory.
 * @module @deepseek-ai/dsh-ea-host/workspaces
 */
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve, sep } from 'node:path'

/** Stable per-task workspace path and how it was created. */
export interface PreparedWorkspace {
  readonly path: string
  readonly mode: 'worktree' | 'directory'
}

/** Create and validate isolated task/delegation directories. */
export class WorkspaceService {
  private readonly log: (...args: unknown[]) => void

  constructor(options: { log?: (...args: unknown[]) => void } = {}) {
    this.log = options.log ?? (() => {})
  }

  /**
   * Prepare a workspace for a task or delegation under one root.
   * @param root - project workspace or Bot personal workspace.
   * @param id - task/delegation id used as the directory name.
   * @returns the isolated directory.
   */
  prepare(root: string, id: string): PreparedWorkspace {
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Workspace id contains unsupported characters')
    const base = resolve(root)
    if (!existsSync(base)) throw new Error(`Workspace root does not exist: ${base}`)
    const git = existsSync(join(base, '.git'))
    const parent = join(base, '.ea', git ? 'worktrees' : 'tasks')
    const target = join(parent, id)
    this.assertInside(base, target)
    if (existsSync(target)) {
      mkdirSync(join(target, 'artifacts'), { recursive: true })
      return { path: target, mode: git ? 'worktree' : 'directory' }
    }
    mkdirSync(parent, { recursive: true })
    if (git) {
      try {
        execFileSync('git', ['-C', base, 'worktree', 'add', '--detach', target, 'HEAD'], { stdio: 'ignore', timeout: 60_000 })
      } catch (error) {
        throw new Error(`git worktree preparation failed: ${error instanceof Error ? error.message : String(error)}`)
      }
      mkdirSync(join(target, 'artifacts'), { recursive: true })
      return { path: target, mode: 'worktree' }
    }
    mkdirSync(target, { recursive: true })
    mkdirSync(join(target, 'artifacts'), { recursive: true })
    for (const file of ['PROJECT.md', 'MEMORY.md']) {
      const source = join(base, file)
      if (existsSync(source)) {
        try {
          copyFileSync(source, join(target, file))
        } catch (error) {
          this.log('workspace document copy failed', file, error)
        }
      }
    }
    return { path: target, mode: 'directory' }
  }

  /**
   * Remove one task or delegation directory.
   *
   * Git worktrees are removed through git so the repository's worktree
   * metadata is pruned as well. A plain directory is removed directly. The
   * method only touches the two generated subtrees below the root.
   * @param root - project or Bot workspace root.
   * @param id - task/delegation id.
   * @returns whether a directory was removed.
   */
  remove(root: string, id: string): boolean {
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Workspace id contains unsupported characters')
    const base = resolve(root)
    const candidates = [join(base, '.ea', 'worktrees', id), join(base, '.ea', 'tasks', id)]
    let removed = false
    for (const target of candidates) {
      this.assertInside(base, target)
      if (!existsSync(target)) continue
      const isWorktree = target.includes(`${sep}.ea${sep}worktrees${sep}`)
      if (isWorktree && existsSync(join(base, '.git'))) {
        try {
          execFileSync('git', ['-C', base, 'worktree', 'remove', '--force', target], { stdio: 'ignore', timeout: 60_000 })
          execFileSync('git', ['-C', base, 'worktree', 'prune'], { stdio: 'ignore', timeout: 60_000 })
        } catch (error) {
          throw new Error(`git worktree cleanup failed: ${error instanceof Error ? error.message : String(error)}`)
        }
      } else {
        rmSync(target, { recursive: true, force: true })
      }
      removed = true
    }
    return removed
  }

  /**
   * Prepare a delegation directory in a Bot's personal workspace.
   * @param botWorkspace - Bot personal workspace root.
   * @param id - delegation id.
   * @returns the isolated directory.
   */
  prepareDelegation(botWorkspace: string, id: string): PreparedWorkspace {
    return this.prepare(botWorkspace, id)
  }

  private assertInside(root: string, target: string): void {
    const normalized = resolve(target)
    if (normalized !== root && !normalized.startsWith(root + sep)) {
      throw new Error('Workspace path escapes its root')
    }
  }
}
