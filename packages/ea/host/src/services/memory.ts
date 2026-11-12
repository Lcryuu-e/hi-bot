import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeId, nowIso, type EnterpriseStore } from '../store.ts';
import { MemoryEntrySchema, type MemoryCreate, type MemoryEntry, type Project } from '@ea/shared';

export class AuditService {
  constructor(private readonly store: EnterpriseStore) {}

  append(input: Omit<import('@ea/shared').AuditEvent, 'id' | 'at'> & { at?: string; id?: string }) {
    return this.store.appendAudit({
      ...input,
      id: input.id ?? makeId('audit'),
      at: input.at ?? nowIso(),
    } as import('@ea/shared').AuditEvent);
  }

  list(limit = 200) {
    return this.store.listAudit(limit);
  }
}

export class ProjectMemoryService {
  constructor(private readonly store: EnterpriseStore) {}

  private projectDir(project: Project): string {
    return project.workspacePath;
  }

  ensureProjectFiles(project: Project): void {
    const dir = this.projectDir(project);
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(dir, 'artifacts'), { recursive: true });
    const brief = [
      `# ${project.name}`,
      '',
      `> 项目 ID：${project.id}`,
      '',
      '## 目标',
      project.goal,
      '',
      '## 范围',
      project.scope || '（未填写）',
      '',
      '## 验收标准',
      ...(project.successCriteria.length ? project.successCriteria.map((item) => `- ${item}`) : ['- （未填写）']),
      '',
      '## 协作规则',
      '- 项目内用户消息只由主 Bot 承接；工作 Bot 不直接回复用户。',
      '- 工作 Bot 在任务节点用 project_feedback 发阶段反馈，反馈直接进入项目动态。',
      '- 项目记忆只在本项目内可见；跨项目不可见。',
      '- 高风险动作必须审批，并留下审计记录。',
      '',
    ].join('\n');
    this.writeText(join(dir, 'PROJECT.md'), brief);
  }

  add(
    project: Project,
    input: MemoryCreate,
    source: { botId?: string; sessionId?: string },
  ): MemoryEntry {
    const at = nowIso();
    const entry = MemoryEntrySchema.parse({
      id: makeId('mem'),
      projectId: project.id,
      kind: input.kind,
      content: input.content,
      evidence: input.evidence ?? [],
      sourceBotId: source.botId,
      sourceSessionId: source.sessionId,
      taskId: input.taskId,
      createdAt: at,
      updatedAt: at,
    });
    this.store.appendMemory(entry);
    this.rewriteMemoryMarkdown(project);
    return entry;
  }

  list(projectId: string, limit = 100): MemoryEntry[] {
    return this.store.listMemory(projectId).slice(-limit).reverse();
  }

  search(projectId: string, query: string, limit = 20): MemoryEntry[] {
    const q = query.trim().toLowerCase();
    if (!q) return this.list(projectId, limit);
    return this.store
      .listMemory(projectId)
      .filter((entry) => `${entry.content} ${entry.evidence.join(' ')}`.toLowerCase().includes(q))
      .slice(-limit)
      .reverse();
  }

  /** Bounded context for a worker session; recent facts/decisions plus project brief. */
  contextSummary(project: Project, taskBrief?: string, maxEntries = 8): string {
    const entries = this.store
      .listMemory(project.id)
      .filter((entry) => entry.kind === 'fact' || entry.kind === 'decision' || entry.kind === 'handoff')
      .slice(-maxEntries);
    const lines = [
      `## 项目：${project.name}`,
      `目标：${project.goal}`,
      project.scope ? `范围：${project.scope}` : '',
      project.successCriteria.length ? `验收：${project.successCriteria.join('；')}` : '',
      '',
      '## 项目共享记忆（只在本项目可见）',
      ...(entries.length
        ? entries.map((entry) => `- [${entry.kind}] ${entry.content}${entry.evidence.length ? `（证据：${entry.evidence.join('；')}）` : ''}`)
        : ['- （暂无）']),
      '',
      '## 协作规则',
      '- 用户消息只由主 Bot 承接；工作 Bot 不直接回复用户。',
      '- 任务开始、阻塞、交付、需要评审时，用 project_feedback 反馈；不要等任务完全结束才说。',
      '- 需要长期共享的事实/决策，用 project_memory_write 写入，并带证据。',
      '- 高风险外部写操作先 approval_request；不要伪造执行结果。',
    ];
    if (taskBrief) {
      lines.push('', '## 当前任务书', taskBrief);
    }
    return lines.filter(Boolean).join('\n');
  }

  private rewriteMemoryMarkdown(project: Project): void {
    const entries = this.store.listMemory(project.id);
    const byKind = new Map<string, MemoryEntry[]>();
    for (const entry of entries) {
      const list = byKind.get(entry.kind) ?? [];
      list.push(entry);
      byKind.set(entry.kind, list);
    }
    const lines = [
      `# ${project.name} · 项目记忆`,
      '',
      `> 自动生成，来源：项目记忆 JSONL。共 ${entries.length} 条。`,
      '',
    ];
    for (const kind of ['fact', 'decision', 'artifact', 'handoff', 'status']) {
      const list = byKind.get(kind) ?? [];
      if (list.length === 0) continue;
      lines.push(`## ${kind}`, '');
      for (const entry of list.slice(-50)) {
        lines.push(
          `- ${entry.content}${entry.evidence.length ? `  \n  - 证据：${entry.evidence.join('；')}` : ''}${entry.taskId ? `  \n  - 任务：${entry.taskId}` : ''}`,
        );
      }
      lines.push('');
    }
    this.writeText(join(project.workspacePath, 'MEMORY.md'), lines.join('\n'));
  }

  private writeText(path: string, text: string): void {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmp, text, 'utf8');
    renameSync(tmp, path);
  }

  readProjectBrief(project: Project): string {
    const path = join(project.workspacePath, 'PROJECT.md');
    if (!existsSync(path)) {
      this.ensureProjectFiles(project);
      return '';
    }
    try {
      return String(readFileSync(path, 'utf8'));
    } catch {
      return '';
    }
  }
}
