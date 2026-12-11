#!/usr/bin/env node
/** Drive the five-stage probe project: approve each task plan, accept each stage, dispatch the next. */
const base = 'http://127.0.0.1:3082/enterprise/api'
const projectId = process.env.PROJECT_ID
const botId = 'bot_engineer'
const stages = ['ps_manual_1', 'ps_manual_2', 'ps_manual_3', 'ps_manual_4', 'ps_manual_5']
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args)
const get = async (path) => (await fetch(base + path)).json()
const post = async (path, body) => {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
  const text = await res.text()
  try { return { status: res.status, body: JSON.parse(text) } } catch { return { status: res.status, body: text } }
}
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

async function waitFor(fn, label, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await fn()
    if (value) return value
    await sleep(5000)
  }
  log('TIMEOUT', label)
  return undefined
}

const main = async () => {
  for (let index = 0; index < stages.length; index += 1) {
    const stageId = stages[index]
    const plan = await get('/projects/' + projectId + '/plan')
    const stage = plan.stages.find(item => item.id === stageId)
    const taskId = stage.taskIds[0]
    log('stage', index + 1, stageId, 'task', taskId, 'status', stage.status)

    if (stage.status !== 'accepted') {
      const dispatched = await post('/tasks/' + taskId + '/reassign', { assigneeBotId: botId })
      log('dispatch', dispatched.status, dispatched.body?.status ?? dispatched.body?.message)
      const done = await waitFor(async () => {
        const task = await get('/tasks/' + taskId)
        if (task.status === 'planning') {
          const taskPlan = await get('/tasks/' + taskId + '/plan')
          if (taskPlan?.status === 'pending') {
            const reviewed = await post('/tasks/' + taskId + '/plan-review', { decision: 'approved', feedback: '按计划执行并产出文件。' })
            log('approve plan', reviewed.status, reviewed.body?.status)
          }
        }
        return task.status === 'done' ? task : undefined
      }, 'task ' + taskId, 15 * 60_000)
      if (done === undefined) { log('stop at stage', index + 1); return }
      log('task done', taskId, 'artifacts', (done.artifacts ?? []).length)
      const accepted = await post('/projects/' + projectId + '/plan/stages/' + stageId + '/accept')
      log('accept', accepted.status, Array.isArray(accepted.body?.stages) ? 'ok' : JSON.stringify(accepted.body).slice(0, 160))
    }
  }
  const project = await get('/projects/' + projectId)
  log('final project', project.status, project.deliveredAt)
}

main().catch(error => { console.error(error); process.exit(1) })
