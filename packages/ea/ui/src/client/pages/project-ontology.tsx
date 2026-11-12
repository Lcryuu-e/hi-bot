/** 项目本体：域摘要、对象/动作/策略、校验与实例预览。 */
import { useMemo, useState, type ReactNode } from 'react';
import type { OntologyDomainSummary, Project } from '@ea/shared';
import { ontologyApi } from '../api.ts';
import { errorText } from '../api.ts';
import { type ResourceState, useApiData, useMutate } from '../data.ts';
import { mockOntologyDomains, mockOntologyInstances, mockOntologySchema } from '../mock.ts';
import { useToast } from '../toast.ts';
import {
  Badge,
  CodeBlock,
  DegradedBanner,
  EmptyState,
  ErrorBanner,
  KVList,
  LoadingBlock,
  RiskBadge,
  Select,
  Spinner,
} from '../components.ts';
import { CubeIcon, RefreshIcon, ShieldIcon } from '../icons.ts';

interface SchemaAction {
  name?: string;
  label?: string;
  risk?: string;
  requireApproval?: boolean;
  connector?: string;
}

interface SchemaObject {
  name?: string;
  label?: string;
  fields?: unknown[];
}

interface SchemaPolicy {
  id?: string;
  rule?: string;
}

function readArray<T>(schema: Record<string, unknown> | undefined, key: string): T[] {
  if (!schema) return [];
  const candidates: unknown[] = [schema[key]];
  const nested = schema.schema;
  if (nested && typeof nested === 'object') candidates.push((nested as Record<string, unknown>)[key]);
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate as T[];
  }
  return [];
}

export function ProjectOntology({ project }: { project: Project }): ReactNode {
  const toast = useToast();
  const domainId = project.ontologyDomain || 'project-delivery';
  const domains = useApiData<OntologyDomainSummary[]>('ontology:domains', ontologyApi.list, {
    mock: mockOntologyDomains,
    cacheMs: 15_000,
  });
  const schemaState = useApiData<{ domain: string; version: number; schema: Record<string, unknown> }>(
    `ontology:schema:${domainId}`,
    () => ontologyApi.get(domainId),
    { mock: { domain: domainId, version: 3, schema: mockOntologySchema }, cacheMs: 15_000 },
  );

  const schema = schemaState.data?.schema;
  const actions = useMemo(() => readArray<SchemaAction>(schema, 'actions'), [schema]);
  const objects = useMemo(() => readArray<SchemaObject>(schema, 'objects'), [schema]);
  const policies = useMemo(() => readArray<SchemaPolicy>(schema, 'policies'), [schema]);

  const [instanceType, setInstanceType] = useState('');
  const objectTypes = useMemo(() => objects.map((item) => item.name).filter((name): name is string => Boolean(name)), [objects]);
  const activeType = instanceType || objectTypes[0] || '';
  const instances = useApiData<unknown[]>(
    `ontology:instances:${domainId}:${activeType}`,
    () => ontologyApi.instances(domainId, { type: activeType, limit: 20 }),
    { mock: mockOntologyInstances[domainId] ?? [], cacheMs: 15_000, enabled: Boolean(activeType) },
  );

  const { pending, run } = useMutate();
  const [validateResult, setValidateResult] = useState<{ ok: boolean; errors: string[] } | null>(null);

  const validate = () =>
    run('validate', () => ontologyApi.validate(domainId), {
      onSuccess: (result) => {
        setValidateResult(result);
        toast.push(result.ok ? 'ok' : 'err', result.ok ? '本体校验通过' : `校验失败：${result.errors.length} 个错误`);
      },
      onError: (message) => toast.push('err', message),
    });

  const summary = (domains.data ?? []).find((item) => item.id === domainId);

  return (
    <div className="ea-ontology-view">
      {schemaState.degraded ? <DegradedBanner error={schemaState.error} what="本体" /> : null}
      {schemaState.error && !schemaState.degraded ? <ErrorBanner message={schemaState.error} onRetry={schemaState.refresh} /> : null}

      <div className="ea-ontology-grid">
        <section className="ea-card">
          <header className="ea-ontology-head">
            <div>
              <h2 className="ea-name">{summary?.label ?? domainId}</h2>
              <p className="ea-role">项目绑定域：<span className="ea-code">{domainId}</span></p>
            </div>
            <div className="ea-chip-row">
              {summary ? <Badge tone={summary.status === 'published' ? 'ok' : 'warn'}>{summary.status === 'published' ? '已发布' : '草稿'}</Badge> : null}
              <Badge tone="default">v{schemaState.data?.version ?? summary?.version ?? '—'}</Badge>
            </div>
          </header>
          <KVList
            items={[
              { key: 'objects', label: '对象类型', value: objects.length || summary?.objectCount || '—' },
              { key: 'actions', label: '动作', value: actions.length || summary?.actionCount || '—' },
              { key: 'policies', label: '策略', value: policies.length || '—' },
              { key: 'connector', label: '连接器', value: 'mock（M1）' },
              { key: 'note', label: '说明', value: '中高风险动作必须审批，执行结果带 receipt 与 verified。' },
            ]}
          />
          <div className="ea-card-actions">
            <button className="ea-btn ea-btn-primary" onClick={() => void validate()} disabled={pending === 'validate'}>
              {pending === 'validate' ? '校验中…' : '校验本体配置'}
            </button>
            <button className="ea-btn" onClick={() => { schemaState.refresh(); domains.refresh(); }}>
              <RefreshIcon size={14} /> 刷新
            </button>
          </div>
          {validateResult ? (
            <div className={`ea-banner ${validateResult.ok ? 'ea-banner-ok' : 'ea-banner-danger'}`} style={{ marginTop: 12 }}>
              {validateResult.ok ? '校验通过：引用完整性与策略语法都正常。' : (
                <>
                  <strong>校验失败：</strong>
                  <ul className="ea-error-list">{validateResult.errors.map((error) => <li key={error}>{error}</li>)}</ul>
                </>
              )}
            </div>
          ) : null}
        </section>

        <section className="ea-card">
          <h2 className="ea-name">动作与风险</h2>
          <p className="ea-role">项目内的本体动作由策略判定是否允许或需要审批。</p>
          {pending === 'publish' ? <Spinner label="发布中…" /> : null}
          {actions.length === 0 ? (
            <p className="ea-muted">当前域没有声明动作，或 schema 结构暂不可解析。</p>
          ) : (
            <div className="ea-table-wrap">
              <table className="ea-table ea-table-compact">
                <thead>
                  <tr><th>动作</th><th>风险</th><th>审批</th></tr>
                </thead>
                <tbody>
                  {actions.map((action, index) => (
                    <tr key={action.name ?? index}>
                      <td><span className="ea-mono">{action.name ?? '—'}</span>{action.label ? <div className="ea-table-sub">{action.label}</div> : null}</td>
                      <td><RiskBadge risk={action.risk} /></td>
                      <td>{action.requireApproval ? <Badge tone="warn">需审批</Badge> : <Badge tone="ok">自动</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="ea-section">
        <div className="ea-section-head">
          <h2 className="ea-section-title">对象类型</h2>
          <span className="ea-section-extra">{objects.length} 个对象</span>
        </div>
        {objects.length === 0 ? (
          <EmptyState icon={<CubeIcon size={26} />} title="没有解析到对象类型" description="schema 结构可能来自不同版本；可在管理后台查看原始 schema。" />
        ) : (
          <div className="ea-object-grid">
            {objects.map((object) => (
              <div className="ea-card ea-object-card" key={object.name}>
                <div className="ea-object-name">{object.label ?? object.name}</div>
                <div className="ea-mono ea-muted">{object.name}</div>
                {Array.isArray(object.fields) ? (
                  <div className="ea-chip-row" style={{ marginTop: 8 }}>
                    {object.fields.map((field, index) => (
                      <span className="ea-chip" key={index}>{typeof field === 'string' ? field : String((field as { name?: string }).name ?? '—')}</span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="ea-grid ea-grid-2">
        <section className="ea-card">
          <h2 className="ea-name"><ShieldIcon size={15} /> 策略</h2>
          {policies.length === 0 ? <p className="ea-muted">没有解析到策略条目。</p> : (
            <div className="ea-list" style={{ marginTop: 10 }}>
              {policies.map((policy, index) => (
                <div className="ea-row" key={policy.id ?? index}>
                  <div>
                    <div className="ea-row-title ea-mono">{policy.id ?? `policy-${index + 1}`}</div>
                    <div className="ea-row-sub">{policy.rule ?? '—'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="ea-card">
          <h2 className="ea-name">实例预览</h2>
          <div className="ea-inline-form">
            <Select
              value={activeType}
              onChange={setInstanceType}
              options={objectTypes.length === 0 ? [{ value: '', label: '无对象类型' }] : objectTypes.map((name) => ({ value: name, label: name }))}
            />
            <button className="ea-btn" onClick={instances.refresh} disabled={instances.loading}>刷新</button>
          </div>
          {instances.degraded ? <p className="ea-muted">演示实例数据；Host 本体实例接口接入后自动切换。</p> : null}
          {instances.loading ? <Spinner /> : (instances.data ?? []).length === 0 ? (
            <p className="ea-muted">该类型还没有实例。</p>
          ) : (
            <div className="ea-table-wrap">
              <table className="ea-table ea-table-compact">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>类型</th>
                    <th>摘要</th>
                  </tr>
                </thead>
                <tbody>
                  {(instances.data ?? []).map((instance, index) => {
                    const record = (instance ?? {}) as Record<string, unknown>;
                    const label = typeof record.title === 'string' ? record.title : typeof record.name === 'string' ? record.name : '—';
                    return (
                      <tr key={String(record.id ?? index)}>
                        <td className="ea-mono">{String(record.id ?? '—')}</td>
                        <td>{String(record.type ?? activeType)}</td>
                        <td>{label}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <details className="ea-details">
        <summary>查看原始 schema（JSON）</summary>
        <CodeBlock value={schema ?? {}} maxHeight={420} />
      </details>
    </div>
  );
}
