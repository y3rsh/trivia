import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { Pack } from '../src/engine/pack'
import type { Command } from '../src/engine/protocol'
import type { ServerMessage, Snapshot } from '../src/engine/view'
import { profile, testPack, testPassword } from './fixture'

const port = 8791
const url = 'http://127.0.0.1:' + port
let dir: string
let processHandle: ChildProcessWithoutNullStreams

async function worker() {
  let output = ''
  processHandle = spawn(
    process.execPath,
    [
      'node_modules/wrangler/bin/wrangler.js',
      'dev',
      '--port',
      String(port),
      '--persist-to',
      dir,
      '--var',
      'HOST_PASSWORD:' + testPassword,
      '--var',
      'DEV_SIMULATION:false',
    ],
    { env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
  )
  processHandle.stdout.on('data', (value) => {
    output += String(value)
  })
  processHandle.stderr.on('data', (value) => {
    output += String(value)
  })
  await vi
    .waitFor(
      async () => {
        if (processHandle.exitCode !== null) throw new Error(output)
        const response = await fetch(url + '/api/packs')
        expect(response.status).toBe(200)
      },
      { timeout: 20000, interval: 135 },
    )
    .catch((error) => {
      throw new Error(output, { cause: error })
    })
}

async function stop() {
  if (!processHandle || processHandle.exitCode !== null || processHandle.signalCode) return
  const done = new Promise<void>((resolve) => processHandle.once('exit', () => resolve()))
  processHandle.kill('SIGTERM')
  await done
}
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'trivia-worker-'))
  await worker()
}, 25000)
afterAll(async () => {
  await stop()
  if (dir) await rm(dir, { recursive: true, force: true })
}, 15000)

const sockets = new Set<WebSocket>()
type TeamAccess = { token: string; recovery: string; teamId: string }

async function http<T = unknown>(
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const response = await fetch(url + '/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, data: (await response.json()) as T }
}

async function connect(code: string, token?: string) {
  const socket = new WebSocket(url.replace('http:', 'ws:') + '/api/games/' + code + '/socket')
  sockets.add(socket)
  socket.addEventListener('close', () => sockets.delete(socket))
  let state: Snapshot | undefined
  const answers = new Map<string, Extract<ServerMessage, { kind: 'ack' }>>()
  socket.addEventListener('open', () => socket.send(JSON.stringify({ kind: 'hello', token })))
  socket.addEventListener('message', (event) => {
    const data = JSON.parse(String(event.data)) as ServerMessage
    if (data.kind === 'snapshot') state = data.state
    if (data.kind === 'ack') answers.set(data.id, data)
  })
  await vi.waitFor(() => expect(state).toBeDefined())
  return {
    get state() {
      return state!
    },
    socket,
    async send(command: Command, id = crypto.randomUUID()) {
      answers.delete(id)
      socket.send(JSON.stringify({ kind: 'command', id, command }))
      await vi.waitFor(() => expect(answers.has(id)).toBe(true))
      return answers.get(id)!
    },
  }
}

it('runs multiplayer on workerd with isolation, idempotency, transfer and restart recovery', async () => {
  try {
    const data = { title: 'Rehearsal', theme: 'christmas', packId: 'custom', pack: testPack }
    expect((await http('dev')).status).toBe(404)
    expect((await http('games', { ...data, password: 'wrong' })).status).toBe(403)
    expect(
      (await http('games', { ...data, password: testPassword }, { Origin: 'https://example.com' }))
        .status,
    ).toBe(403)
    const created = await http<{ code: string; token: string }>('games', {
      ...data,
      password: testPassword,
    })
    expect(created.status).toBe(201)
    const { code, token } = created.data
    expect((await http('games/' + code + '/pack')).status).toBe(403)
    expect(
      (await http<Pack>('games/' + code + '/pack', undefined, { Authorization: 'Bearer ' + token }))
        .data.rounds[0].questions[0].answer,
    ).toBe('Kevin')
    const a = (await http<TeamAccess>('games/' + code + '/join', profile('Elves'))).data
    const b = (await http<TeamAccess>('games/' + code + '/join', profile('Reindeer'))).data
    const [host, tv, one, two] = await Promise.all([
      connect(code, token),
      connect(code),
      connect(code, a.token),
      connect(code, b.token),
    ])
    expect((await tv.send({ type: 'start' })).ok).toBe(false)
    expect((await host.send({ type: 'start' })).ok).toBe(true)
    expect((await host.send({ type: 'next' })).ok).toBe(true)
    expect(tv.state.question?.prompt).toBeNull()
    await host.send({ type: 'reveal' })
    expect(host.state.timer.deadline).not.toBeNull()
    const buzz = { type: 'buzz', questionId: 'buzz' } as const
    const results = await Promise.all([one.send(buzz), two.send(buzz)])
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(host.state.buzzes).toHaveLength(1)
    const winner = host.state.activeBuzzer!
    expect((await one.send({ type: 'judge', teamId: winner, verdict: 'correct' })).ok).toBe(false)
    const award = { type: 'judge', teamId: winner, verdict: 'correct' } as const
    const id = crypto.randomUUID()
    expect((await host.send(award, id)).ok).toBe(true)
    expect((await host.send(award, id)).ok).toBe(true)
    expect(host.state.ledger?.filter((item) => item.teamId === winner)).toHaveLength(1)
    await host.send({ type: 'answer' })
    await host.send({ type: 'next' })
    await host.send({ type: 'reveal' })
    expect(
      (await one.send({ type: 'submit', questionId: 'text', value: 'some private answer' })).ok,
    ).toBe(true)
    await vi.waitFor(() =>
      expect(
        host.state.responses.some((response) => response.value === 'some private answer'),
      ).toBe(true),
    )
    expect(JSON.stringify(tv.state)).not.toContain('some private answer')
    expect(JSON.stringify(two.state)).not.toContain('some private answer')
    expect(tv.state.question?.answer).toBeNull()
    const lastSubmission = { type: 'submit', questionId: 'text', value: 'second guess' } as const
    const lastId = crypto.randomUUID()
    expect((await two.send(lastSubmission, lastId)).ok).toBe(true)
    expect((await two.send(lastSubmission, lastId)).ok).toBe(true)
    await vi.waitFor(() =>
      expect(tv.state.responses.some((response) => response.value === 'some private answer')).toBe(
        true,
      ),
    )
    expect(tv.state.phase).toBe('answer')
    expect(tv.state.timer.deadline).toBeNull()
    expect(tv.state.responses).toHaveLength(2)
    const transfer = await http<TeamAccess>('games/' + code + '/recover', { recovery: a.recovery })
    expect(transfer.status).toBe(200)
    const pending = await connect(code, transfer.data.token)
    expect(pending.state.self?.status).toBe('pending')
    expect((await pending.send(buzz)).ok).toBe(false)
    expect((await host.send({ type: 'transfer', teamId: a.teamId, approved: true })).ok).toBe(true)
    await vi.waitFor(() => {
      expect(one.socket.readyState).toBe(WebSocket.CLOSED)
      expect(pending.state.self?.status).toBe('approved')
    })
    await stop()
    await worker()
    const restored = await connect(code, token)
    expect(restored.state.phase).toBe('answer')
    expect((await connect(code)).state.responses).toContainEqual(
      expect.objectContaining({ teamId: a.teamId, value: 'some private answer' }),
    )
    expect(restored.state.teams.find((team) => team.id === winner)?.score).toBe(100)
    expect((await restored.send(award, id)).ok).toBe(true)
    expect(restored.state.ledger?.filter((item) => item.teamId === winner)).toHaveLength(1)
    const restoredController = await connect(code, transfer.data.token)
    expect(restoredController.state.self?.submitted).toBe('some private answer')
  } finally {
    for (const socket of sockets) socket.close()
  }
}, 45000)

it('closes submissions on the authoritative alarm without a client command', async () => {
  try {
    const { data } = await http<{ code: string; token: string }>('games', {
      title: 'Timer rehearsal',
      theme: 'classic',
      packId: 'custom',
      pack: testPack,
      password: testPassword,
    })
    const host = await connect(data.code, data.token)
    expect((await host.send({ type: 'approvalRequired', enabled: true })).ok).toBe(true)
    expect((await host.send({ type: 'start' })).ok).toBe(true)
    const a = (await http<TeamAccess>('games/' + data.code + '/join', profile('Mistletoe'))).data
    const b = (await http<TeamAccess>('games/' + data.code + '/join', profile('Snowflakes'))).data
    const phone = await connect(data.code, a.token)
    expect(phone.state.self?.status).toBe('pending')
    expect((await host.send({ type: 'approveTeam', teamId: a.teamId, approved: true })).ok).toBe(
      true,
    )
    expect((await host.send({ type: 'approveTeam', teamId: b.teamId, approved: true })).ok).toBe(
      true,
    )
    await host.send({ type: 'registration', locked: true })
    expect((await http('games/' + data.code + '/join', profile('Candles'))).status).toBe(400)
    await host.send({ type: 'next' })
    await host.send({ type: 'reveal' })
    expect(host.state.timer.deadline).not.toBeNull()
    await vi.waitFor(() => expect(phone.state.phase).toBe('locked'), {
      timeout: 8000,
      interval: 80,
    })
    expect(phone.state.timer).toEqual({ deadline: null, remaining: 0 })
    expect((await phone.send({ type: 'buzz', questionId: 'buzz' })).ok).toBe(false)
  } finally {
    for (const socket of sockets) socket.close()
  }
}, 14000)

it('connects remote MCP clients with room-scoped host controls and shared retry receipts', async () => {
  const create = () =>
    http<{ code: string; token: string }>('games', {
      password: testPassword,
      title: 'MCP rehearsal',
      theme: 'christmas',
      packId: 'custom',
      pack: testPack,
    })
  const { data: room } = await create()
  const endpoint = new URL(url + '/api/games/' + room.code + '/mcp')
  const open = async (token?: string) => {
    const client = new Client({ name: 'test-agent', version: '1.0' })
    await client.connect(
      new StreamableHTTPClientTransport(endpoint, {
        requestInit: { headers: token ? { Authorization: 'Bearer ' + token } : {} },
      }),
    )
    return client
  }
  const spectator = await open()
  const host = await open(room.token)
  try {
    expect((await spectator.listTools()).tools.map((t) => t.name)).toEqual(['get_game_state'])
    const hostTools = (await host.listTools()).tools.map((t) => t.name)
    expect(hostTools).toEqual(expect.arrayContaining(['send_host_command', 'get_host_guide']))
    const guide = await host.callTool({ name: 'get_host_guide' })
    const advice = JSON.parse((guide.content as { text: string }[])[0].text) as {
      phase: string
      actions: Record<string, string>
    }
    expect(advice.phase).toBe('lobby')
    expect(advice.actions).not.toHaveProperty('revealSetting')
    expect(advice.actions.reveal).toContain('start the countdown')
    expect(advice.actions.answer).toContain('team submissions')
    expect(advice.actions.lockWagers).toContain('wager')
    expect(advice.actions).not.toHaveProperty('buzz')
    expect(
      (
        await host.callTool({
          name: 'send_host_command',
          arguments: {
            requestId: crypto.randomUUID(),
            command: { type: 'buzz', questionId: 'q1' },
          },
        })
      ).isError,
    ).toBe(true)
    const read = async (client: Client) => {
      const response = await client.callTool({ name: 'get_game_state' })
      const blocks = response.content as { type: string; text: string }[]
      return JSON.parse(blocks[0].text) as Snapshot
    }
    expect((await read(spectator)).ledger).toBeUndefined()
    expect((await read(host)).ledger).toEqual([])
    const args = {
      requestId: crypto.randomUUID(),
      command: { type: 'screen', screen: 'scores' } as const,
    }
    expect((await spectator.callTool({ name: 'send_host_command', arguments: args })).isError).toBe(
      true,
    )
    expect((await host.callTool({ name: 'send_host_command', arguments: args })).isError).toBe(
      false,
    )
    const state = await read(spectator)
    expect(state.screen).toBe('scores')
    const preview = await host.callTool({
      name: 'send_host_command',
      arguments: { requestId: crypto.randomUUID(), command: { type: 'sound', sound: 'buzz' } },
    })
    expect(preview.isError).toBe(false)
    const afterPreview = await read(spectator)
    expect(afterPreview.sound).toEqual({ name: 'buzz', sequence: 1 })
    expect(afterPreview.activeBuzzer).toBeNull()
    const live = await connect(room.code, room.token)
    try {
      expect((await live.send(args.command, args.requestId)).ok).toBe(true)
      expect((await read(host)).version).toBe(afterPreview.version)
    } finally {
      live.socket.close()
    }
    const sendHost = async (command: Command) => {
      const result = await host.callTool({
        name: 'send_host_command',
        arguments: { requestId: crypto.randomUUID(), command },
      })
      expect(result.isError).toBe(false)
    }
    await sendHost({ type: 'start' })
    await sendHost({ type: 'addTeam', profile: profile('Red') })
    await sendHost({ type: 'addTeam', profile: profile('Blue') })
    await sendHost({ type: 'select', questionId: 'text' })
    await sendHost({ type: 'reveal' })
    expect((await read(spectator)).responses).toEqual([])
    await sendHost({ type: 'answer' })
    expect((await read(spectator)).responses).toHaveLength(2)
    await sendHost({ type: 'showAnswers' })
    expect((await read(spectator)).responses).toEqual([])
    expect(
      (
        await fetch(endpoint, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + (await create()).data.token },
        })
      ).status,
    ).toBe(401)
  } finally {
    await host.close()
    await spectator.close()
  }
})

it('discovers the site MCP and creates and hosts a room without reconnecting', async () => {
  const catalog = await fetch(url + '/.well-known/ai-catalog.json')
  expect(catalog.headers.get('content-type')).toContain('application/ai-catalog+json')
  const card = await fetch(url + '/api/mcp/server-card')
  expect(await card.json()).toMatchObject({ remotes: [{ url: url + '/api/mcp' }] })
  const client = new Client({ name: 'site-agent-test', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL(url + '/api/mcp')))
  const call = (name: string, args: Record<string, unknown>) =>
    client.callTool({ name, arguments: args })
  try {
    expect((await call('create_game', { password: 'wrong' })).isError).toBe(true)
    const created = await call('create_game', { password: testPassword })
    expect(created.isError).toBe(false)
    const { roomCode, hostKey } = JSON.parse((created.content as { text: string }[])[0].text) as {
      roomCode: string
      hostKey: string
    }
    const args = {
      roomCode,
      requestId: crypto.randomUUID(),
      command: { type: 'screen', screen: 'scores' },
    }
    expect((await call('send_host_command', { ...args, hostKey: '0'.repeat(48) })).isError).toBe(
      true,
    )
    expect((await call('send_host_command', { ...args, hostKey })).isError).toBe(false)
    const state = await call('get_game_state', { roomCode: roomCode.toLowerCase() })
    const publicState = JSON.parse((state.content as { text: string }[])[0].text) as Snapshot
    expect(publicState.screen).toBe('scores')
    expect(publicState.ledger).toBeUndefined()
    expect((await call('get_host_guide', { roomCode })).isError).toBe(false)
  } finally {
    await client.close()
  }
})
