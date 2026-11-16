/**
 * Board placeholder page.
 *
 * The rail's third entry exists so the navigation matches the product design;
 * the cross-project board itself ships in a later phase.
 * @module @deepseek-ai/dsh-ea-ui/client/pages/board
 */

import type { ReactNode } from 'react'
import { EmptyState, Page, PageHeader } from '../components.tsx'
import { BoardIcon } from '../icons.tsx'

/** Cross-project task board, not yet implemented. */
export function BoardPanel(): ReactNode {
  return (
    <Page>
      <PageHeader
        title="看板"
        subtitle="把各项目的任务汇到一处，按状态看进度。"
      />
      <EmptyState
        icon={<BoardIcon size={22} />}
        title="看板即将上线"
        description="下一阶段会把各项目任务按状态分列汇总，并接到任务详情。"
      />
    </Page>
  )
}
