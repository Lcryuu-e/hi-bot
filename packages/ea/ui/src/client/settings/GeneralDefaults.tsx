/**
 * General settings row: workspace defaults folded into an advanced block so
 * daily settings stay uncluttered.
 */
import { type ReactNode } from 'react'
import { DefaultsForm } from './DefaultsForm.tsx'

/** Render the advanced defaults block. */
export function GeneralDefaults(): ReactNode {
  return (
    <details className="ea-general-defaults">
      <summary>企业运行默认值（高级）</summary>
      <DefaultsForm />
    </details>
  )
}
