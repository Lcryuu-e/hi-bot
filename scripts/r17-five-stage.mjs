#!/usr/bin/env node
/**
 * Drive the five-stage probe project: approve each task plan, accept each stage, dispatch the next.
 *
 * Requires EA_COOKIE (a Cookie header value) or EA_TOKEN (the one-shot URL token printed by dsh web).
 */
const origin = process.env.EA_ORIGIN ?? 'http://127.0.0.1:3082'
const base = origin + '/enterprise/api'
const projectId = process.env.PROJECT_ID
const botId = 'bot_engineer'
const stages = ['ps_manual_1', 'ps_manual_2', 'ps_manual_3', 'ps_manual_4', 'ps_manual_5']
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args)
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

if (!projectId) throw new Error('PROJECT_ID is required')

async function resolveCookie() {
  if (process.env.EA_COOKIE) return process.env.EA_COOKIE
  const token = process.env.EA_TOKEN
  if (!token) throw new Error('Set EA_COOKIE or EA_TOKEN (the dsh web entry token)')
  const response = await fetch(origin + '/?token=' + encodeURIComponent(token), { redirect: 'manual' })
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : []
  const cookie = cookies.find(value => value.startsWith('dsh-auth-'))
  if (!cookie) throw new Error('Login returned no dsh-auth cookie; the token may be stale')
  return cookie.split(';')[0]
}

const cookie = await resolveCookie()
const headers = { cookie }

async function readJson(response, path) {
  const text = await response.text()
  if (!response.ok) {
    let detail = text.slice(0, 200)
    try { detail = JSON.stringify(JSON.parse(text)) } catch { /* keep raw */ }
    throw new Error(`${response.status} ${path}: ${detail}`)
  }
  try { return JSON.parse(text) } catch { throw new Error(`Non-JSON response from ${path}`) }
}

const get = async (path) => readJson(await fetch(base + path, { headers }), path)
const post = async (path, body) => readJson(await fetch(base + path, {
  method: 'POST',
  headers: { ...headers, 'content-type': 'application/json' },
  body: JSON.stringify(body ?? {}),
}), path)

async function waitFor(fn, label, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await fn()
    if (value) return value
    await sleep(5000)
  }
  throw new Error('TIMEOUT: ' + label)
}

const main = async () => {
  for (let index = 0; index < stages.length; index += 1) {
    const stageId = stages[index]
    const plan = await get('/projects/' + projectId + '/plan')
    const stage = plan.stages.find(item => item.id === stageId)
    if (!stage) throw new Error('Unknown stage ' + stageId)
    const taskId = stage.taskIds[0]
    log('stage', index + 1, stageId, 'task', taskId, 'status', stage.status)

    if (stage.status !== 'accepted') {
      const dispatched = await post('/tasks/' + taskId + '/reassign', { assigneeBotId: botId })
      log('dispatch', dispatched.status ?? 'ok')
      const done = await waitFor(async () => {
        const task = await get('/tasks/' + taskId)
        if (task.status === 'planning') {
          const taskPlan = await get('/tasks/' + taskId + '/plan')
          if (taskPlan?.status === 'pending') {
            const reviewed = await post('/tasks/' + taskId + '/plan-review', { decision: 'approved', feedback: '按计划执行并产出文件。' })
            log('approve plan', reviewed.status ?? 'ok')
          }
        }
        return task.status === 'done' ? task : undefined
      }, 'task ' + taskId, 15 * 60_000)
      log('task done', taskId, 'artifacts', (done.artifacts ?? []).length)
      await post('/projects/' + projectId + '/plan/stages/' + stageId + '/accept')
      log('accept', stageId)
    }
  }
  const project = await get('/projects/' + projectId)
  if (project.status !== 'completed') throw new Error('Project did not complete: ' + project.status)
  log('final project', project.status, project.deliveredAt)
}

main().catch(error => { console.error(error); process.exit(1) })
