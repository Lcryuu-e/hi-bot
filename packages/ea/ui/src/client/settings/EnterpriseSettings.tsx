/**
 * Enterprise settings section: workspace defaults, data & backup, and the
 * ontology knowledge layer. Registered into the native Settings dialog.
 */
import { useState, type ReactNode } from 'react'
import { Tabs } from '../components.tsx'
import { DefaultsForm } from './DefaultsForm.tsx'
import { DataPanel } from './DataPanel.tsx'
import { OntologyPanel } from './OntologyPanel.tsx'

const TABS = [
  { key: 'defaults', label: '默认值' },
  { key: 'data', label: '数据与备份' },
  { key: 'ontology', label: '本体' },
] as const

type TabKey = (typeof TABS)[number]['key']

/** Render the enterprise settings page. */
export function EnterpriseSettings(): ReactNode {
  const [tab, setTab] = useState<TabKey>('defaults')
  return (
    <div className="ea-settings-page">
      <Tabs tabs={TABS.map(item => ({ key: item.key, label: item.label }))} active={tab} onChange={key => setTab(key as TabKey)} />
      {tab === 'defaults' ? <DefaultsForm /> : null}
      {tab === 'data' ? <DataPanel /> : null}
      {tab === 'ontology' ? <OntologyPanel /> : null}
    </div>
  )
}
