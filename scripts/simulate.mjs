import { setTimeout as delay } from 'node:timers/promises'

const base = new URL(process.env.TRIVIA_DEMO_URL ?? 'http://127.0.0.1:8787')
const pace = Number(process.env.TRIVIA_DEMO_PACE ?? 900)
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  throw new Error('Run the simulator against a local Wrangler server.')
}

async function request(path, body) {
  const response = await fetch(new URL('/api/' + path, base), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new Error((await response.json()).error)
  return response.json()
}

const clients = new Set()
async function connect(code, token) {
  const url = new URL('/api/games/' + code + '/socket', base)
  url.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(url)
  clients.add(socket)
  let state
  const pending = new Map()
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Socket did not connect')), 5000)
    socket.addEventListener('open', () => socket.send(JSON.stringify({ kind: 'hello', token })))
    socket.addEventListener('message', (event) => {
      const packet = JSON.parse(event.data)
      if (packet.kind === 'snapshot') {
        state = packet.state
        clearTimeout(timeout)
        resolve()
      }
      if (packet.kind === 'ack') pending.get(packet.id)?.(packet)
    })
  })
  return {
    get state() {
      return state
    },
    close() {
      socket.close()
    },
    send(command) {
      const id = crypto.randomUUID()
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          pending.delete(id)
          reject(new Error('Timed out waiting for ' + command.type))
        }, 5000)
        pending.set(id, (packet) => {
          clearTimeout(timeout)
          pending.delete(id)
          resolve(packet)
        })
        socket.send(JSON.stringify({ kind: 'command', id, command }))
      })
    },
  }
}

const category = 'Christmas Rehearsal'
const pack = {
  version: 1,
  id: 'rehearsal',
  name: 'Christmas Rehearsal',
  rounds: [
    {
      id: 'rehearsal',
      name: 'Warm-up',
      navigation: 'sequence',
      categories: [category],
      questions: [
        {
          id: 'buzzer',
          mode: 'buzz',
          category,
          prompt: 'What is the name of the reindeer with a red nose?',
          answer: 'Rudolph',
          points: 100,
        },
        {
          id: 'write-in',
          mode: 'text',
          category,
          prompt: 'In Home Alone, which city are the McCallisters flying to?',
          answer: 'Paris',
          points: 100,
        },
      ],
    },
    {
      id: 'final',
      name: 'Final wager',
      navigation: 'sequence',
      categories: [category],
      questions: [
        {
          id: 'final',
          mode: 'wager',
          category,
          prompt: 'Who wrote A Christmas Carol?',
          answer: 'Charles Dickens',
          points: 100,
        },
      ],
    },
  ],
}
try {
  const { enabled } = await request('dev')
  if (!enabled) throw new Error('Set DEV_SIMULATION=true in .dev.vars before starting Wrangler.')
  if (!process.env.HOST_PASSWORD) process.loadEnvFile('.dev.vars')
  const password = process.env.HOST_PASSWORD
  if (!password) throw new Error('Set HOST_PASSWORD in .dev.vars or the environment.')
  const { code, token } = await request('games', {
    title: 'Christmas Rehearsal',
    theme: 'christmas',
    password,
    packId: pack.id,
    pack,
  })
  const register = (name, avatar, color) =>
    request('games/' + code + '/join', { name, avatar, color })
  const [elves, reindeer] = await Promise.all([
    register('The Elves', '🎄', '#3e917b'),
    register('The Reindeer', '🦌', '#bc414e'),
  ])
  const host = await connect(code, token)
  let first = await connect(code, elves.token)
  const second = await connect(code, reindeer.token)
  const hostSend = async (type, args = {}) => {
    const receipt = await host.send({ type, ...args })
    if (!receipt.ok) throw new Error(receipt.error)
    await delay(pace)
  }
  console.log('Watch the rehearsal at ' + new URL('/display/' + code, base).href)
  await delay(pace * 4)
  await hostSend('start')
  await hostSend('next')
  await hostSend('reveal')
  await hostSend('open')
  const buzz = { type: 'buzz', questionId: 'buzzer' }
  const receipts = await Promise.all([first.send(buzz), second.send(buzz)])
  if (receipts.filter((receipt) => receipt.ok).length !== 1)
    throw new Error('Expected a single buzzer winner')
  const winner = receipts[0].ok ? elves.teamId : reindeer.teamId
  await hostSend('judge', { teamId: winner, verdict: 'correct' })
  await hostSend('answer')
  await hostSend('next')
  await hostSend('reveal')
  await hostSend('open')
  first.close()
  first = await connect(code, elves.token)
  await Promise.all([
    first.send({ type: 'submit', questionId: 'write-in', value: 'Paris' }),
    second.send({ type: 'submit', questionId: 'write-in', value: 'London' }),
  ])
  await hostSend('close')
  await hostSend('judge', { teamId: elves.teamId, verdict: 'correct' })
  await hostSend('judge', { teamId: reindeer.teamId, verdict: 'incorrect' })
  await hostSend('answer')
  await hostSend('showAnswers')
  await hostSend('next')
  await hostSend('next')
  await first.send({ type: 'wager', questionId: 'final', value: 50 })
  await second.send({ type: 'wager', questionId: 'final', value: 0 })
  await hostSend('lockWagers')
  await hostSend('reveal')
  await hostSend('open')
  await Promise.all([
    first.send({ type: 'submit', questionId: 'final', value: 'Charles Dickens' }),
    second.send({ type: 'submit', questionId: 'final', value: 'Jane Austen' }),
  ])
  await hostSend('close')
  await hostSend('judge', { teamId: elves.teamId, verdict: 'correct' })
  await hostSend('judge', { teamId: reindeer.teamId, verdict: 'incorrect' })
  await hostSend('answer')
  await hostSend('revealWager', { teamId: reindeer.teamId })
  await hostSend('revealWager', { teamId: elves.teamId })
  await hostSend('next')
  if (host.state.phase !== 'finished')
    throw new Error('The rehearsal did not reach final standings')
  console.log(host.state.teams.map((team) => team.name + ' — ' + team.score + ' points').join('\n'))
} catch (error) {
  console.error('Rehearsal failed. ' + error.message)
  process.exitCode = 1
} finally {
  for (const socket of clients) socket.close()
}
