/** 项目记忆：检索、新增、来源与证据。 */
import { useMemo, useState, type ReactNode } from 'react';
import type { MemoryEntry, MemoryKind, Project } from '@ea/shared';
import { projectsApi } from '../api.ts';
import { relativeTime, shortId, useApiData, useMutate, type ResourceState } from '../data.ts';
import { mockMemory } from '../mock.ts';
import { useToast } from '../toast.ts';
import {
  Badge,
  DegradedBanner,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingBlock,
  MemoryKindBadge,
  Modal,
  SearchInput,
  Select,
  TextArea,
  TimeAgo,
} from '../components.ts';
import { MemoryIcon, PlusIcon, RefreshIcon } from '../icons.ts';

const KINDS: Array<{ value: MemoryKind | 'all'; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'fact', label: '事实' },
  { value: 'decision', label: '决策' },
  { value: 'artifact', label: '产物' },
  { value: 'handoff', label: '交接' },
  { value: 'status', label: '状态' },
];

export function ProjectMemory({ project }: { project: Project }): ReactNode {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<MemoryKind | 'all'>('all');
  const [adding, setAdding] = useState(false);
  const memory = useApiData<MemoryEntry[]>(`project:${project.id}:memory`, () => projectsApi.memory(project.id, { limit: 200 }), {
    mock: mockMemory[project.id] ?? [],
    cacheMs: 5_000,
    pollMs: 20_000,
  });

  const items = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return (memory.data ?? []).filter((entry) => {
      if (kind !== 'all' && entry.kind !== kind) return false;
      if (keyword && !entry.content.toLowerCase().includes(keyword)) return false;
      return true;
    }).slice().sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  }, [memory.data, kind, query]);

  return (
    <div className="ea-memory-view">
      <div className="ea-toolbar">
        <div className="ea-toolbar-left">
          <SearchInput value={query} onChange={setQuery} placeholder="搜索项目记忆…" />
          <div className="ea-chip-row">
            {KINDS.map((item) => (
              <button
                key={item.value}
                className={`ea-chip ea-chip-button${kind === item.value ? ' ea-chip-active' : ''}`}
                onClick={() => setKind(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="ea-toolbar-right">
          <button className="ea-btn" onClick={memory.refresh} disabled={memory.loading}><RefreshIcon size={14} /> 刷新</button>
          <button className="ea-btn ea-btn-primary" onClick={() => setAdding(true)}><PlusIcon size={14} /> 新增记忆</button>
        </div>
      </div>

      {memory.degraded ? <DegradedBanner error={memory.error} what="项目记忆" /> : null}
      {memory.error && !memory.degraded ? <ErrorBanner message={memory.error} onRetry={memory.refresh} /> : null}

      {memory.loading && (memory.data ?? []).length === 0 ? (
        <LoadingBlock label="加载项目记忆…" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<MemoryIcon size={28} />}
          title={query || kind !== 'all' ? '没有匹配的记忆' : '项目还没有记忆'}
          description={query || kind !== 'all' ? '换个关键词或类型筛选。' : '事实、决策、产物、交接会沉淀在这里，供主 Bot 与工作 Bot 编译任务上下文。'}
          action={<button className="ea-btn ea-btn-primary" onClick={() => setAdding(true)}><PlusIcon size={14} /> 新增记忆</button>}
        />
      ) : (
        <div className="ea-memory-list">
          {items.map((entry) => (
            <article className="ea-card ea-memory-card" key={entry.id}>
              <header className="ea-memory-head">
                <MemoryKindBadge kind={entry.kind} />
                <TimeAgo iso={entry.createdAt} />
                <span className="ea-mono ea-muted">{shortId(entry.id)}</span>
              </header>
              <p className="ea-memory-content">{entry.content}</p>
              <footer className="ea-memory-foot">
                {entry.sourceBotId ? <Badge tone="default">来源 Bot：{entry.sourceBotId}</Badge> : null}
                {entry.taskId ? <span className="ea-chip ea-mono">任务 {shortId(entry.taskId)}</span> : null}
                {entry.evidence.length > 0 ? (
                  <span className="ea-chip-row">
                    {entry.evidence.map((evidence) => <code className="ea-code" key={evidence}>{evidence}</code>)}
                  </span>
                ) : null}
              </footer>
            </article>
          ))}
        </div>
      )}

      <AddMemoryModal
        open={adding}
        project={project}
        onClose={() => setAdding(false)}
        onCreated={() => {
          setAdding(false);
          memory.refresh();
          toast.push('ok', '记忆已写入项目');
        }}
        onError={(message) => toast.push('err', message)}
      />
    </div>
  );
}

function AddMemoryModal({
  open,
  project,
  onClose,
  onCreated,
  onError,
}: {
  open: boolean;
  project: Project;
  onClose: () => void;
  onCreated: () => void;
  onError: (message: string) => void;
}): ReactNode {
  const { pending, run } = useMutate();
  const [kind, setKind] = useState<MemoryKind>('fact');
  const [content, setContent] = useState('');
  const [evidence, setEvidence] = useState('');
  const [error, setError] = useState<string | undefined>();

  const submit = () =>
    run('create', () => projectsApi.memoryCreate(project.id, {
      kind,
      content: content.trim(),
      evidence: evidence.split('\n').map((line) => line.trim()).filter(Boolean),
    }), {
      onSuccess: () => {
        setContent('');
        setEvidence('');
        setError(undefined);
        onCreated();
      },
      onError: (message) => {
        setError(message);
        onError(message);
      },
    });

  return (
    <Modal
      open={open}
      title="新增项目记忆"
      subtitle={`${project.name} · 记忆只在项目内可见`}
      onClose={onClose}
      width={620}
      footer={
        <>
          <button className="ea-btn" onClick={onClose}>取消</button>
          <button className="ea-btn ea-btn-primary" onClick={() => void submit()} disabled={!content.trim() || pending === 'create'}>
            {pending === 'create' ? '写入中…' : '写入记忆'}
          </button>
        </>
      }
    >
      <div className="ea-form">
        <Field label="类型">
          <Select
            value={kind}
            onChange={(value) => setKind(value as MemoryKind)}
            options={[
              { value: 'fact', label: '事实 fact' },
              { value: 'decision', label: '决策 decision' },
              { value: 'artifact', label: '产物 artifact' },
              { value: 'handoff', label: '交接 handoff' },
              { value: 'status', label: '状态 status' },
            ]}
          />
        </Field>
        <Field label="内容" required hint="写成可复用的结论，不要只写过程。">
          <TextArea value={content} onChange={setContent} rows={5} placeholder="例如：create_deliverable 按「客户外发件必须审批」执行。" />
        </Field>
        <Field label="证据（每行一条，可选）">
          <TextArea value={evidence} onChange={setEvidence} rows={2} placeholder="文件路径 / 反馈 id / 链接" />
        </Field>
        <p className="ea-muted">写入时间：{relativeTime(new Date().toISOString())} · 由当前用户写入</p>
        {error ? <p className="ea-error">{error}</p> : null}
      </div>
    </Modal>
  );
}
