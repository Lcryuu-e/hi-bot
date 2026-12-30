/** Example project, Bots, and documents for the AI co-creation interaction preview. */

export const PROJECT = {
  id: 'project-knowledge',
  name: '制造企业 AI 知识库',
  description: '客户交付项目',
  leadBotId: 'lead',
}

export const BOTS = {
  lead: {
    id: 'lead',
    name: 'bot主管',
    role: '项目主 Bot · 总调度',
    color: '#17b8ae',
    color2: '#0f928e',
  },
  strategy: {
    id: 'strategy',
    name: '产品战略研究员',
    role: '行业研究 · 方案策略',
    color: '#2e7cf6',
    color2: '#1f5ed1',
  },
  fde: {
    id: 'fde',
    name: 'FDE 产品经理',
    role: '客户交付 · 实施方案',
    color: '#f2aa3c',
    color2: '#db7f16',
  },
}

const markdownContent = `
  <h1>制造企业 AI 知识库建设方案</h1>
  <p class="doc-lede" data-ai-target>现在，制造企业的设备手册、工艺标准和售后案例分散在多个系统里。一线员工找资料很花时间，而且同一个问题经常得到不同的答案。</p>
  <h2>一、建设目标</h2>
  <p data-ai-target>我们希望先让高频问题有标准答案，再慢慢补齐长尾资料。这样既能让大家更快查到内容，也能减少重复回答同一个问题的成本。</p>
  <ul class="doc-list">
    <li>建立统一的知识入口，减少跨系统查找。</li>
    <li>让一线人员在三步之内找到可执行的标准答案。</li>
    <li>把知识贡献和更新纳入日常流程，而不是额外工作。</li>
  </ul>
  <h2>二、总体思路</h2>
  <p data-ai-target>这件事不只是买一套搜索工具。更关键的是把知识谁负责、怎么更新、出错了怎么反馈都定下来，否则库建起来很快会过期。</p>
  <p data-ai-target>我们准备用“统一治理 + 场景牵引 + 持续运营”的方式来建设知识库，先选设备维护和售后支持两个场景做试点，跑通以后再复制到更多部门。</p>
  <blockquote>先做“能被一线使用”的知识，再追求“覆盖所有内容”。</blockquote>
  <h2>三、实施路径</h2>
  <p data-ai-target>第一阶段用两周梳理资料清单和内容责任人；第二阶段完成知识加工、标签体系和检索入口；第三阶段在小范围试用，并根据反馈调整。</p>
  <table class="doc-table">
    <thead><tr><th>阶段</th><th>关键动作</th><th>预计周期</th></tr></thead>
    <tbody>
      <tr><td>启动</td><td>资料盘点、分类标准、责任人确认</td><td>2 周</td></tr>
      <tr><td>试点</td><td>设备维护与售后支持两个场景上线</td><td>3 周</td></tr>
      <tr><td>推广</td><td>管理员培训、反馈机制、内容运营</td><td>2 周</td></tr>
    </tbody>
  </table>
  <h2>四、数据治理与安全</h2>
  <p data-ai-target>资料进来之前要做去重和版本核对，重要的工艺参数必须能追溯到来源。涉及客户和设备的敏感信息，需要按角色控制访问范围。</p>
  <p data-ai-target>为了让大家愿意用，知识库要嵌进现有的工作流程，而不是再增加一套系统。每天的工作群里能直接提问和跳转，比单独做一个门户更有效。</p>
  <h2>五、验收与运营</h2>
  <p data-ai-target>验收时重点看三件事：高频问题能不能被找到、答案有没有明确的维护人、更新后能不能及时被检索到。只统计访问量是不够的。</p>
  <p data-ai-target>上线后安排每周一次知识巡检，每月复盘一次检索日志，把没人看的内容归档，把经常被问到的问题补成标准卡片。</p>
  <h2>六、风险与应对</h2>
  <p data-ai-target>最大的风险不是技术，而是大家都觉得这是“额外的工作”。所以要在试点期就把知识贡献纳入流程，及时认可做得好的同事，让维护知识变成顺手的事。</p>
`

const wordContent = `
  <div class="word-running-head" contenteditable="false">
    <span>客户实施方案</span>
    <span>机密 · 仅限项目成员</span>
  </div>
  <p class="word-kicker">KNOWLEDGE HUB / IMPLEMENTATION PROPOSAL</p>
  <h1>某制造企业 AI 知识库<br />客户实施方案</h1>
  <p class="word-subtitle">面向设备维护与售后支持场景的落地计划</p>
  <div class="word-summary" contenteditable="false">
    <div><span>项目目标</span><strong>提升一线检索效率</strong></div>
    <div><span>试点范围</span><strong>设备维护 / 售后支持</strong></div>
    <div><span>交付周期</span><strong>6 周</strong></div>
  </div>
  <h2>1. 项目背景</h2>
  <p data-ai-target>客户现在有 6 个业务系统，设备资料和维修记录分散在不同部门。售后工程师遇到问题，往往要先在群里问人，再去共享盘里翻文档，时间成本很高。</p>
  <p data-ai-target>我们前期访谈了 14 位一线员工，发现大家最需要的不是“更多内容”，而是能快速找到最近更新、经过审核的答案。现有资料很多，但缺少统一入口和可信的版本标识。</p>
  <h2>2. 建设目标</h2>
  <p data-ai-target>项目希望在三步之内帮助一线人员找到可执行的标准答案，并让答案对应明确的维护人。对高频问题，平均检索时间要从 8 分钟降到 3 分钟以内。</p>
  <div class="word-figure" contenteditable="false">
    <div class="word-figure-head"><span>试点场景优先级</span><span>内部评估 · 示意</span></div>
    <div class="mini-bars">
      <div class="mini-bar-row"><span>设备维护</span><i><b style="width: 92%"></b></i><strong>92</strong></div>
      <div class="mini-bar-row"><span>售后支持</span><i><b style="width: 86%"></b></i><strong>86</strong></div>
      <div class="mini-bar-row"><span>工艺标准</span><i><b style="width: 74%"></b></i><strong>74</strong></div>
    </div>
    <div class="word-figure-caption">图 1 · 场景优先级综合业务价值、资料成熟度和使用频次评估</div>
  </div>
  <h2>3. 实施路径</h2>
  <p data-ai-target>项目分三段推进：先完成资料盘点和责任人确认，再搭建标签、检索与反馈闭环，最后在试点部门做小范围试用。每个阶段都要留下可验收的记录。</p>
  <div class="word-callout" contenteditable="false">
    <span>关键原则</span>
    <p>先解决高频、可验证的问题，再逐步扩展知识覆盖范围。每个标准答案都要有维护人。</p>
  </div>
  <p data-ai-target>为了保证知识库不是“一次性项目”，我们建议把每周知识巡检放进运营例会，把高频问题纳入各专业的月度复盘。贡献质量要能被人看见，也要和日常流程自然衔接。</p>
  <h2>4. 验收与风险控制</h2>
  <p data-ai-target>验收时我们会同时看检索命中、答案维护率和更新时间三个指标，不只看到访问量。抽样问题要覆盖设备故障、保养周期、备件替换三个典型场景。</p>
  <p data-ai-target>最大的风险是上线后内容退化。为此需要明确内容负责人、定期归档过期资料，并为一线人员保留反馈入口。变更较多的工艺文件，要走版本确认流程。</p>
  <div class="word-running-foot" contenteditable="false"><span>Hi Bot · 客户实施中心</span><span>第 1 页 / 共 4 页</span></div>
`

export const DOCS = [
  {
    id: 'md',
    kind: 'markdown',
    fileName: '企业AI知识库建设方案.md',
    tabLabel: '建设方案.md',
    title: '企业 AI 知识库建设方案',
    ownerBotId: 'strategy',
    taskId: 'T-104',
    taskTitle: '行业调研与建设方案',
    taskBrief: '基于行业访谈形成知识库建设方案，明确建设目标、总体思路、实施路径与验收标准。',
    acceptedVersion: 3,
    version: 3,
    html: markdownContent,
  },
  {
    id: 'word',
    kind: 'word',
    fileName: '客户实施方案.docx',
    tabLabel: '客户实施方案.docx',
    title: '客户实施方案',
    ownerBotId: 'fde',
    taskId: 'T-108',
    taskTitle: '客户实施方案编制',
    taskBrief: '面向客户交付知识库实施方案，说明项目背景、建设目标、实施路径和验收安排。',
    acceptedVersion: 2,
    version: 2,
    html: wordContent,
  },
  {
    id: 'sheet',
    kind: 'excel',
    fileName: '项目排期明细.xlsx',
    tabLabel: '项目排期.xlsx',
    title: '项目排期明细',
    ownerBotId: 'fde',
    taskId: 'T-112',
    taskTitle: '项目排期与资源计划',
    taskBrief: '按阶段拆解知识库项目工作项、负责人、周期与备注，作为项目执行与周会的统一排期。',
    acceptedVersion: 1,
    version: 1,
    workbook: {
      sheets: ['项目排期'],
      columns: [
        { key: 'phase', label: '阶段', width: 64 },
        { key: 'item', label: '工作项', width: 170 },
        { key: 'owner', label: '负责人', width: 82 },
        { key: 'start', label: '开始', width: 74 },
        { key: 'end', label: '结束', width: 74 },
        { key: 'status', label: '状态', width: 80 },
        { key: 'progress', label: '进度', width: 64 },
        { key: 'budget', label: '预算(元)', width: 90 },
        { key: 'note', label: '备注', width: 180 },
      ],
      rows: [
        { phase: '启动', item: '资料盘点', owner: '王敏', start: '12-01', end: '12-05', status: '已完成', progress: '100%', budget: '12000', note: '先找售后和设备的负责人聊一下，看看他们平时都查什么。' },
        { phase: '启动', item: '知识分类标准', owner: '李哲', start: '12-02', end: '12-08', status: '已完成', progress: '100%', budget: '18000', note: '把分类标准发到群里让大家提意见，下周定稿。' },
        { phase: '试点', item: '设备维护场景试用', owner: '陈晨', start: '12-09', end: '12-15', status: '进行中', progress: '60%', budget: '26000', note: '接口字段还没对齐，先让 IT 给个样例数据。' },
        { phase: '试点', item: '售后案例检索', owner: '赵洁', start: '12-09', end: '12-18', status: '进行中', progress: '45%', budget: '16000', note: '试点前给一线做一次 15 分钟的小培训。' },
        { phase: '推广', item: '部门管理员培训', owner: '王敏', start: '12-19', end: '12-22', status: '未开始', progress: '0%', budget: '9000', note: '培训材料不要太多，先讲怎么搜、怎么改、怎么反馈。' },
        { phase: '推广', item: '知识贡献激励规则', owner: '李哲', start: '12-19', end: '12-25', status: '未开始', progress: '0%', budget: '6000', note: '谁负责更新要写清楚，不然发版以后没人管。' },
        { phase: '验收', item: '检索准确率抽样', owner: '陈晨', start: '12-26', end: '12-28', status: '未开始', progress: '0%', budget: '12000', note: '验收标准要和客户对齐，不能只看访问量。' },
        { phase: '验收', item: '月度运营机制', owner: '赵洁', start: '12-29', end: '12-31', status: '未开始', progress: '0%', budget: '8000', note: '先把前十高频问题做成标准卡片。' },
        { phase: '合计', item: '', owner: '', start: '', end: '', status: '', progress: '', budget: '=SUM(H2:H9)', note: '' },
      ],
    },
  },
]

export const INITIAL_DOC_IDS = DOCS.map((doc) => doc.id)
