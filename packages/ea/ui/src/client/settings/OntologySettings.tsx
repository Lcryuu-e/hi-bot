/**
 * Settings › 本体: domain overview, instance data, and business flow presets.
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { OntologyDomainSummary } from '@ea/shared'
import { ontologyApi } from '../api.ts'
import { Badge, ErrorBanner, Tabs } from '../components.tsx'
import { useApiData } from '../data.ts'
import { FlowList } from './flows/FlowList.tsx'
import { OntologyData } from './OntologyData.tsx'

const TABS = [
  { key: 'overview', label: '概览' },
  { key: 'data', label: '数据' },
  { key: 'flows', label: '业务流' },
] as const

type TabKey = (typeof TABS)[number]['key']

/** Render the ontology settings page. */
export function OntologySettings(): ReactNode {
  const domains = useApiData<OntologyDomainSummary[]>('ea:settings:ontology', ontologyApi.list, { cacheMs: 5_000 })
  const [tab, setTab] = useState<TabKey>('overview')
  const [domain, setDomain] = useState<string | undefined>(undefined)
  const list = domains.data ?? []
  const active = domain ?? list[0]?.id ?? 'project-delivery'

  useEffect(() => {
    if (domain === undefined && list.length > 0) setDomain(list[0]!.id)
  }, [domain, list])

  return (
    <div className="ea-settings-page">
      <Tabs tabs={TABS.map(item => ({ key: item.key, label: item.label }))} active={tab} panelId="ea-ontology" onChange={key => setTab(key as TabKey)} />
      <div role="tabpanel" id={`ea-ontology-panel-${tab}`} aria-labelledby={`ea-ontology-tab-${tab}`}>
        {tab === 'overview' ? (
          <div className="ea-settings-section">
            <p className="ea-role">
            本体是公司知识（客户、员工、团队、关系）与动作策略；项目与任务的事实数据在项目页，不写入本体。
            </p>
            {domains.error !== undefined ? <ErrorBanner message={domains.error} onRetry={domains.refresh} /> : null}
            <div className="ea-ontology-cards">
              {list.map(item => (
                <div className="ea-ontology-card" key={item.id}>
                  <div className="ea-row-title">{item.label} <span className="ea-muted">{item.id}</span></div>
                  <div className="ea-row-sub">v{item.version} · {item.status === 'published' ? '已发布' : '草稿'} · {item.objectCount} 对象 / {item.actionCount} 动作</div>
                  <Badge tone={item.status === 'published' ? 'ok' : 'warn'}>{item.status === 'published' ? '已发布' : '草稿'}</Badge>
                </div>
              ))}
            </div>
            <p className="ea-muted">域结构与种子随产品发布，启动时自动同步；这里不提供手动发布。</p>
          </div>
        ) : null}
        {tab === 'data' ? <OntologyData domain={active} /> : null}
        {tab === 'flows' ? <FlowList /> : null}
      </div>
    </div>
  )
}
