/**
 * Built-in business flows shipped with the product.
 *
 * Seeded once when `flows.json` does not exist. Users may edit or delete them;
 * they are ordinary flow documents, not protected resources.
 */
import { BusinessFlowSchema, type BusinessFlow, type FlowNode } from '@ea/shared'

function node(id: string, title: string, y: number, patch: Partial<FlowNode> = {}): FlowNode {
  return {
    id,
    title,
    brief: '',
    outputs: [],
    acceptance: [],
    approval: false,
    position: { x: 80, y },
    ...patch,
  }
}

function edge(id: string, from: string, to: string) {
  return { id, from, to }
}

/** @returns freshly parsed built-in flows stamped at `at`. */
export function seedFlows(at: string): BusinessFlow[] {
  const base = { createdAt: at, updatedAt: at, enabled: true, version: 1, description: '', ontologyDomain: 'project-delivery', project: { goal: '', scope: '', successCriteria: [] }, docPolicy: '' }
  return [
    BusinessFlowSchema.parse({
      ...base,
      id: 'flow_client_delivery',
      name: '客户交付',
      description: '从需求澄清到验收结项的标准客户交付流程；每一步都要求可验收的文档。',
      docPolicy: '文档统一放在 artifacts/ 目录；文件名使用「序号-名称.md」；结论先行，附证据与来源。',
      project: {
        goal: '按客户需求完成一次可验收的交付',
        scope: '需求澄清、方案设计、实施交付、验收结项',
        successCriteria: ['客户书面确认验收', '所有约定文档齐备'],
      },
      graph: {
        nodes: [
          node('fn_cd_clarify', '需求澄清', 0, {
            brief: '梳理客户目标、范围与验收口径，形成可确认的需求文档。',
            outputs: [{ id: 'fo_cd_req', title: '需求确认单', format: 'markdown', required: true, spec: '含目标、范围、验收标准、里程碑四节；每条验收标准必须可判定。' }],
            acceptance: ['目标与范围书面确认', '验收标准双方一致', '里程碑与时间点明确'],
          }),
          node('fn_cd_design', '方案设计', 180, {
            brief: '基于需求给出可执行方案与工作量评估。',
            outputs: [
              { id: 'fo_cd_plan', title: '实施方案', format: 'markdown', required: true, spec: '含总体思路、关键步骤、风险与应对、时间安排。' },
              { id: 'fo_cd_quote', title: '工作量与报价', format: 'xlsx', required: false, spec: '按模块拆分工作量与成本。' },
            ],
            acceptance: ['方案覆盖全部需求项', '风险与依赖已列出'],
          }),
          node('fn_cd_deliver', '实施交付', 360, {
            brief: '按方案实施，保留过程记录与产出清单。',
            outputs: [{ id: 'fo_cd_record', title: '实施记录', format: 'markdown', required: true, spec: '按日期记录关键动作、变更与结果，附产出路径。' }],
            acceptance: ['全部交付项完成', '过程记录可追溯', '变更已确认'],
          }),
          node('fn_cd_accept', '验收结项', 540, {
            brief: '组织客户验收，输出验收报告并归档。',
            approval: true,
            outputs: [{ id: 'fo_cd_report', title: '验收报告', format: 'markdown', required: true, spec: '含验收范围、逐条结论、遗留问题与后续建议。' }],
            acceptance: ['客户逐条确认', '遗留问题有责任人与期限'],
          }),
        ],
        edges: [
          edge('fe_cd_1', 'fn_cd_clarify', 'fn_cd_design'),
          edge('fe_cd_2', 'fn_cd_design', 'fn_cd_deliver'),
          edge('fe_cd_3', 'fn_cd_deliver', 'fn_cd_accept'),
        ],
      },
    }),
    BusinessFlowSchema.parse({
      ...base,
      id: 'flow_content_publish',
      name: '内容发布',
      description: '选题到复盘的内容生产流程，审核节点需人工通过。',
      docPolicy: '成稿与素材统一放 artifacts/；标题与摘要需给出备选。',
      project: {
        goal: '完成一轮内容策划、生产与发布',
        scope: '选题、撰写、审核、发布与复盘',
        successCriteria: ['内容按计划发布', '数据回收并复盘'],
      },
      graph: {
        nodes: [
          node('fn_cp_topic', '选题策划', 0, {
            brief: '确定目标读者、主题与发布渠道。',
            outputs: [{ id: 'fo_cp_outline', title: '选题与大纲', format: 'markdown', required: true, spec: '含目标读者、核心观点、结构大纲、发布渠道。' }],
            acceptance: ['目标与角度明确', '大纲可支撑成稿'],
          }),
          node('fn_cp_write', '素材与撰写', 180, {
            brief: '收集素材并完成初稿。',
            outputs: [{ id: 'fo_cp_draft', title: '内容初稿', format: 'markdown', required: true, spec: '结构清楚、事实有来源、长度符合渠道要求。' }],
            acceptance: ['事实与引用可核查', '标题与摘要各 2 个备选'],
          }),
          node('fn_cp_review', '审核校对', 360, {
            brief: '事实、合规与文字校对。',
            approval: true,
            outputs: [{ id: 'fo_cp_review', title: '审核记录', format: 'markdown', required: true, spec: '列出修改项与结论。' }],
            acceptance: ['事实与合规通过', '错别字与格式检查完成'],
          }),
          node('fn_cp_publish', '发布与复盘', 540, {
            brief: '按计划发布并回收数据。',
            outputs: [{ id: 'fo_cp_retro', title: '发布复盘', format: 'markdown', required: true, spec: '含发布时间、渠道数据、有效结论与下次改进。' }],
            acceptance: ['发布链接可访问', '数据与结论记录完整'],
          }),
        ],
        edges: [
          edge('fe_cp_1', 'fn_cp_topic', 'fn_cp_write'),
          edge('fe_cp_2', 'fn_cp_write', 'fn_cp_review'),
          edge('fe_cp_3', 'fn_cp_review', 'fn_cp_publish'),
        ],
      },
    }),
    BusinessFlowSchema.parse({
      ...base,
      id: 'flow_research_report',
      name: '调研报告',
      description: '资料收集、分析、成稿到评审的调研流程。',
      docPolicy: '证据与结论分开放；所有引用附来源链接或文件路径。',
      project: {
        goal: '产出一份有证据支撑的调研报告',
        scope: '资料收集、分析框架、撰写、评审',
        successCriteria: ['结论有证据', '报告通过评审'],
      },
      graph: {
        nodes: [
          node('fn_rr_collect', '资料收集', 0, {
            brief: '围绕问题收集一手/二手资料并标注来源。',
            outputs: [{ id: 'fo_rr_sources', title: '资料清单', format: 'markdown', required: true, spec: '每条含来源、日期、可信度与关键信息。' }],
            acceptance: ['覆盖主要信息源', '来源可追溯'],
          }),
          node('fn_rr_analyze', '分析与框架', 180, {
            brief: '建立分析框架，形成初步结论。',
            outputs: [{ id: 'fo_rr_framework', title: '分析框架', format: 'markdown', required: true, spec: '问题拆解、判断依据、关键假设与待验证点。' }],
            acceptance: ['结论与证据对应', '假设与风险列出'],
          }),
          node('fn_rr_write', '撰写报告', 360, {
            brief: '按框架成稿，结论先行。',
            outputs: [{ id: 'fo_rr_report', title: '调研报告', format: 'markdown', required: true, spec: '摘要、结论、证据、建议四部分；每条结论附来源。' }],
            acceptance: ['结论有证据', '建议可执行'],
          }),
          node('fn_rr_review', '评审定稿', 540, {
            brief: '评审并定稿归档。',
            approval: true,
            outputs: [{ id: 'fo_rr_final', title: '评审记录', format: 'markdown', required: true, spec: '评审意见与处理结果。' }],
            acceptance: ['评审意见闭环', '定稿归档'],
          }),
        ],
        edges: [
          edge('fe_rr_1', 'fn_rr_collect', 'fn_rr_analyze'),
          edge('fe_rr_2', 'fn_rr_analyze', 'fn_rr_write'),
          edge('fe_rr_3', 'fn_rr_write', 'fn_rr_review'),
        ],
      },
    }),
  ]
}
