import { DurableObject } from 'cloudflare:workers'
import { z } from 'zod'
import { apply, expireTimer, makeGame, register, type Game } from '../engine/game'
import { packSchema, type Pack } from '../engine/pack'
import {
  codePattern,
  incoming,
  teamSchema,
  themeSchema,
  type Command,
  type Role,
} from '../engine/protocol'
import { project, type ServerMessage } from '../engine/view'
import { packs, packSummaries } from '../packs'

import { serveRoomMcp, serveSiteMcp } from './mcp'

interface Env {
  GAMES: DurableObjectNamespace<GameRoom>
  ASSETS: Fetcher
  TRIVIA_LAN_IP?: string
  HOST_PASSWORD?: string
  DEV_SIMULATION?: string
}
type SocketState = { role: Role | null; hash?: string; count: number; since: number }
type Receipt = Extract<ServerMessage, { kind: 'ack' }>
const noCache = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: noCache })
const failure = (error: string, status = 400) => json({ error }, status)
const newSecret = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
const digest = async (value: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('')
const secretPattern = /^[a-f0-9]{48}$/
const bearer = (request: Request) =>
  request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{48})$/)?.[1]
const clientKey = (request: Request) => request.headers.get('CF-Connecting-IP') ?? 'local'
const simEnabled = (url: URL, env: Env) =>
  env.DEV_SIMULATION === 'true' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
const createSchema = z.object({
  password: z.string().max(256),
  title: z.string().trim().min(1).max(70),
  theme: themeSchema,
  packId: z.string().max(50),
  pack: packSchema.optional(),
})
const transferSchema = z.object({ recovery: z.string().regex(secretPattern) })
const ROOM_KEY = 'room'

async function readJson(request: Request, limit: number) {
  const stream: ReadableStream<Uint8Array> | null = request.body
  const reader = stream?.getReader()
  if (!reader) throw new Error('Expected a JSON request body')
  const decoder = new TextDecoder()
  let bytes = 0
  let body = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > limit) {
      await reader.cancel()
      throw new Error('Request is too large')
    }
    body += decoder.decode(value, { stream: true })
  }
  return JSON.parse(body + decoder.decode()) as unknown
}

async function passwordMatches(input: string, expected: string) {
  const [a, b] = await Promise.all([digest(input), digest(expected)])
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
function shuffled(pack: Pack) {
  for (const round of pack.rounds) {
    if (!round.randomize) continue
    for (let index = round.questions.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1))
      const previous = round.questions[index]
      round.questions[index] = round.questions[other]
      round.questions[other] = previous
    }
  }
  return pack
}
function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(5)), (value) => chars[value & 31]).join(
    '',
  )
}

async function createGame(
  env: Env,
  body: z.infer<typeof createSchema>,
  client: string,
): Promise<{ code: string; token: string } | { error: string; status: number }> {
  const rate = env.GAMES.getByName('admission:' + (await digest(client)).slice(0, 2))
  if (!(await rate.allow(await digest(client), 30, 60000)))
    return { error: 'Too many attempts. Try again in a minute.', status: 429 }
  if (!env.HOST_PASSWORD || !(await passwordMatches(body.password, env.HOST_PASSWORD)))
    return { error: 'Host password is incorrect or hosting is not configured', status: 403 }
  const pack = body.pack ?? packs.find((item) => item.id === body.packId)
  if (!pack) return { error: 'Choose a valid question pack', status: 400 }
  const token = newSecret()
  const hash = await digest(token)
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = randomCode()
    if (await env.GAMES.getByName(code).initialize(code, body.title, body.theme, pack, hash))
      return { code, token }
  }
  return { error: 'Could not allocate a room. Try again.', status: 503 }
}

export class GameRoom extends DurableObject<Env> {
  private get game() {
    return this.ctx.storage.kv.get<Game>(ROOM_KEY)
  }
  private save(game: Game) {
    this.ctx.storage.kv.put(ROOM_KEY, game)
  }

  initialize(code: string, title: string, theme: Game['theme'], pack: Pack, host: string) {
    return this.ctx.storage.transactionSync(() => {
      if (this.game) return false
      this.save(makeGame(code, title, theme, shuffled(pack), host))
      return true
    })
  }

  exportPack(host: string) {
    const game = this.game
    return game && game.host === host ? game.pack : null
  }

  allow(key: string, max: number, window: number) {
    const now = Date.now()
    const stored = this.ctx.storage.kv.get<{ count: number; until: number }>('rate:' + key)
    const bucket = stored && stored.until > now ? stored : { count: 0, until: now + window }
    if (bucket.count >= max) return false
    bucket.count += 1
    this.ctx.storage.kv.put('rate:' + key, bucket)
    return true
  }

  private send(socket: WebSocket, message: ServerMessage) {
    try {
      socket.send(JSON.stringify(message))
    } catch {
      /* The close handler refreshes the roster. */
    }
  }
  private attachment(socket: WebSocket) {
    return socket.deserializeAttachment() as SocketState | undefined
  }
  private authorized(game: Game, socket: SocketState): Role | null {
    const { role, hash } = socket
    if (role?.type === 'display') return role
    if (role?.type === 'host') return hash === game.host ? role : null
    if (role?.type === 'team') {
      const team = game.teams.find((item) => item.id === role.teamId)
      return team &&
        hash &&
        (hash === team.credential ||
          (hash === team.transfer?.credential && team.transfer.status === 'pending'))
        ? role
        : null
    }
    return null
  }
  private broadcast(game: Game) {
    const recipients: { socket: WebSocket; role: Role }[] = []
    const connected = new Set<string>()
    const now = Date.now()
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== WebSocket.OPEN) continue
      const data = this.attachment(socket)
      if (!data?.role) continue
      const role = this.authorized(game, data)
      if (!role) {
        socket.close(4001, 'Controller access changed')
        continue
      }
      if (
        role.type === 'team' &&
        game.teams.some((team) => team.id === role.teamId && team.credential === data.hash)
      )
        connected.add(role.teamId)
      recipients.push({ socket, role })
    }
    for (const { socket, role } of recipients) {
      const state = project(game, role, connected, now)
      if (role.type === 'team' && state.self) {
        const team = game.teams.find((item) => item.id === role.teamId)
        if (team?.credential !== this.attachment(socket)?.hash) {
          state.self = {
            ...state.self,
            status: 'pending',
            submitted: null,
            wager: null,
            verdict: null,
            ready: false,
            maxWager: 0,
          }
        }
      }
      this.send(socket, { kind: 'snapshot', state })
    }
  }
  private changed(game: Game, action: string, id = crypto.randomUUID() as string) {
    game.version += 1
    game.events.push({ id, action, at: Date.now() })
    if (game.events.length > 500) game.events.shift()
    this.save(game)
  }
  private schedule(game: Game, previous: number | null) {
    if (game.timer.deadline === previous) return
    this.ctx.waitUntil(
      game.timer.deadline === null
        ? this.ctx.storage.deleteAlarm()
        : this.ctx.storage.setAlarm(game.timer.deadline),
    )
  }
  override async alarm() {
    const game = this.game
    if (!game || game.timer.deadline === null) return
    if (!expireTimer(game, Date.now())) {
      await this.ctx.storage.setAlarm(game.timer.deadline)
      return
    }
    this.changed(game, 'timer expired')
    this.broadcast(game)
  }

  private mcpSnapshot(role: Role) {
    const current = this.game!
    const previous = current.timer.deadline
    if (expireTimer(current, Date.now())) {
      this.changed(current, 'timer expired')
      this.schedule(current, previous)
      this.broadcast(current)
    }
    const connected = new Set<string>()
    for (const socket of this.ctx.getWebSockets()) {
      const data = this.attachment(socket)
      const teamId = data?.role?.type === 'team' ? data.role.teamId : null
      if (
        socket.readyState === WebSocket.OPEN &&
        teamId &&
        current.teams.some((team) => team.id === teamId && team.credential === data?.hash)
      )
        connected.add(teamId)
    }
    return project(current, role, connected, Date.now())
  }

  async mcpAccess(client: string, hostKey?: string, action?: { id: string; command: Command }) {
    const hash = hostKey ? await digest(hostKey) : undefined
    const game = this.game
    if (!game) return { error: 'Game not found. Check the room code.' }
    if ((hostKey || action) && hash !== game.host)
      return { error: 'Use the private host key for this room.' }
    if (!this.allow('mcp:' + client, 120, 60000)) return { error: 'Too many requests' }
    if (action)
      return {
        receipt: this.runCommand(game, { type: 'host' }, action.id, action.command, Date.now()),
      }
    return { state: this.mcpSnapshot(hash === game.host ? { type: 'host' } : { type: 'display' }) }
  }

  override async fetch(request: Request) {
    const path = new URL(request.url).pathname.split('/').at(-1)
    if (!this.game) return failure('Game not found. Check the code and try again.', 404)
    if (path === 'mcp') {
      const token = bearer(request)
      const hash = token ? await digest(token) : undefined
      const game = this.game!
      if (request.headers.has('Authorization') && hash !== game.host)
        return failure('Invalid room host key', 401)
      const role: Role = hash === game.host ? { type: 'host' } : { type: 'display' }
      const bucket = (await digest(clientKey(request))).slice(0, 3)
      if (!this.allow('mcp:' + bucket, 120, 60000)) return failure('Too many requests', 429)
      return serveRoomMcp(
        request,
        () => {
          return this.mcpSnapshot(role)
        },
        role.type === 'host'
          ? (id, command) => this.runCommand(this.game!, role, id, command, Date.now())
          : undefined,
      )
    }
    if (path === 'status' && request.method === 'GET') return json({ exists: true })
    if (path === 'socket' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      if (
        this.ctx.getWebSockets().length >= 80 ||
        !this.allow('socket:' + clientKey(request), 90, 60000)
      )
        return failure('Too many connections. Try again shortly.', 429)
      const [client, server] = Object.values(new WebSocketPair())
      this.ctx.acceptWebSocket(server)
      server.serializeAttachment({ role: null, count: 0, since: Date.now() } satisfies SocketState)
      return new Response(null, { status: 101, webSocket: client })
    }
    if (request.method !== 'POST') return failure('Unknown game endpoint', 404)
    try {
      if (!this.allow('join:' + clientKey(request), 42, 60000))
        return failure('Too many attempts. Try again shortly.', 429)
      if (path === 'join') {
        const profile = teamSchema.parse(await readJson(request, 4096))
        const token = newSecret()
        const recovery = newSecret()
        const [hash, recoveryHash] = await Promise.all([digest(token), digest(recovery)])
        const game = this.game!
        const team = register(game, profile, hash, crypto.randomUUID())
        this.ctx.storage.transactionSync(() => {
          this.ctx.storage.kv.put('recovery:' + recoveryHash, team.id)
          this.changed(game, 'team joined')
        })
        this.broadcast(game)
        return json({ token, recovery, teamId: team.id }, 201)
      }
      if (path === 'recover') {
        const { recovery } = transferSchema.parse(await readJson(request, 4096))
        const token = newSecret()
        const [recoveryHash, hash] = await Promise.all([digest(recovery), digest(token)])
        const game = this.game!
        const id = this.ctx.storage.kv.get<string>('recovery:' + recoveryHash)
        const team = game.teams.find((item) => item.id === id && item.status !== 'rejected')
        if (!team) return failure('Recovery code is invalid', 403)
        if (team.transfer?.status === 'pending')
          return failure('A transfer is already awaiting the host', 409)
        team.transfer = { id: crypto.randomUUID(), credential: hash, status: 'pending' }
        this.changed(game, 'controller transfer requested')
        this.broadcast(game)
        return json({ token, recovery, teamId: team.id })
      }
      if (path === 'invite') {
        const token = bearer(request)
        const host = token && (await digest(token))
        const { teamId } = z.object({ teamId: z.uuid() }).parse(await readJson(request, 4096))
        const recovery = newSecret()
        const hash = await digest(recovery)
        const game = this.game!
        if (host !== game.host) return failure('Host access required', 403)
        const team = game.teams.find((item) => item.id === teamId && item.status === 'approved')
        if (!team || team.credential || team.transfer?.status === 'pending')
          return failure('Only a team without a controller can get an invite', 409)
        this.ctx.storage.transactionSync(() => {
          const old = this.ctx.storage.kv.get<string>('invite:' + teamId)
          if (old) this.ctx.storage.kv.delete('recovery:' + old)
          this.ctx.storage.kv.put('invite:' + teamId, hash)
          this.ctx.storage.kv.put('recovery:' + hash, teamId)
        })
        return json({ recovery })
      }
    } catch (error) {
      return failure(
        error instanceof z.ZodError
          ? error.issues[0].message
          : 'Unable to complete request: ' +
              (error instanceof Error ? error.message : 'invalid input'),
      )
    }
    return failure('Unknown game endpoint', 404)
  }

  override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    const state = this.attachment(socket)
    if (!state || typeof message !== 'string' || message.length > 4096) {
      socket.close(1008, 'Invalid message')
      return
    }
    const now = Date.now()
    if (now - state.since > 10000) {
      state.since = now
      state.count = 0
    }
    state.count += 1
    socket.serializeAttachment(state)
    if (state.count > 45) {
      socket.close(1008, 'Too many messages')
      return
    }
    let parsed: ReturnType<typeof incoming.safeParse>
    try {
      parsed = incoming.safeParse(JSON.parse(message))
    } catch {
      this.send(socket, { kind: 'error', error: 'Invalid JSON message' })
      return
    }
    if (!parsed.success) {
      this.send(socket, { kind: 'error', error: 'Invalid game message' })
      return
    }
    const packet = parsed.data
    if (packet.kind === 'hello') {
      if (state.role) return
      const token = packet.token
      const hash = token && secretPattern.test(token) ? await digest(token) : undefined
      const game = this.game
      if (!game) return socket.close(4004, 'Room closed')
      const team =
        hash &&
        game.teams.find(
          (item) =>
            hash === item.credential ||
            (hash === item.transfer?.credential && item.transfer.status === 'pending'),
        )
      const role: Role | null = !token
        ? { type: 'display' }
        : hash === game.host
          ? { type: 'host' }
          : team
            ? { type: 'team', teamId: team.id }
            : null
      if (!role) return socket.close(4001, 'Access expired')
      if (socket.readyState !== WebSocket.OPEN || this.attachment(socket)?.role) return
      if (role.type === 'team' && hash) {
        for (const other of this.ctx.getWebSockets()) {
          if (other !== socket && this.attachment(other)?.hash === hash)
            other.close(4002, 'Controller connected in another tab')
        }
      }
      socket.serializeAttachment({ ...state, role, hash })
      const previous = game.timer.deadline
      if (expireTimer(game, Date.now())) {
        this.changed(game, 'timer expired')
        this.schedule(game, previous)
      }
      this.broadcast(game)
      return
    }

    const game = this.game
    const role = game && this.authorized(game, state)
    if (packet.kind === 'ping') {
      if (!game || !role) socket.close(4001, 'Access expired')
      else this.send(socket, { kind: 'pong', version: game.version })
      return
    }
    if (!game || !role || role.type === 'display') {
      this.send(socket, {
        kind: 'ack',
        id: packet.id,
        ok: false,
        error: 'This connection cannot control the game',
      })
      return
    }
    if (
      role.type === 'team' &&
      game.teams.find((team) => team.id === role.teamId)?.credential !== state.hash
    ) {
      this.send(socket, {
        kind: 'ack',
        id: packet.id,
        ok: false,
        error: 'Awaiting host approval to transfer this controller',
      })
      return
    }
    this.send(socket, this.runCommand(game, role, packet.id, packet.command, now))
  }

  private runCommand(
    game: Game,
    role: Exclude<Role, { type: 'display' }>,
    id: string,
    command: Command,
    now: number,
  ) {
    const receiptKey = `command:${role.type === 'host' ? 'host' : role.teamId}:${id}`
    const prior = this.ctx.storage.kv.get<Receipt>(receiptKey)
    if (prior) return prior
    const previous = game.timer.deadline
    if (expireTimer(game, now)) {
      this.changed(game, 'timer expired')
      this.broadcast(game)
    }
    let receipt: Receipt = { kind: 'ack', id: id, ok: true }
    try {
      this.ctx.storage.transactionSync(() => {
        apply(game, role, command, { id: id, now })
        this.changed(game, command.type, id)
        this.ctx.storage.kv.put(receiptKey, receipt)
      })
    } catch (error) {
      receipt = {
        kind: 'ack',
        id: id,
        ok: false,
        error: error instanceof Error ? error.message : 'Command rejected',
      }
      this.ctx.storage.kv.put(receiptKey, receipt)
    }
    this.schedule(receipt.ok ? game : this.game!, previous)
    if (receipt.ok) this.broadcast(game)
    return receipt
  }

  override webSocketClose(socket: WebSocket, code: number) {
    if (socket.readyState !== WebSocket.CLOSED && code !== 1006)
      socket.close(code === 1005 ? 1000 : code)
    const game = this.game
    if (game && this.attachment(socket)?.role?.type === 'team') this.broadcast(game)
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    if (url.pathname === '/api/mcp/server-card' && request.method === 'GET')
      return Response.json(
        {
          $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
          name: 'us.easytrivia/mcp',
          title: 'EasyTrivia',
          version: '1.0.0',
          description: 'Create, host, and follow live EasyTrivia games.',
          websiteUrl: new URL('/connect-ai', url.origin).href,
          remotes: [{ type: 'streamable-http', url: new URL('/api/mcp', url.origin).href }],
        },
        {
          headers: {
            'Content-Type': 'application/mcp-server-card+json',
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'public, max-age=3600',
          },
        },
      )
    const origin = request.headers.get('Origin')
    if (origin && origin !== url.origin) return failure('Cross-origin access is unavailable', 403)
    if (url.pathname === '/api/mcp') {
      const client = clientKey(request)
      const bucket = (await digest(client)).slice(0, 3)
      return serveSiteMcp(
        request,
        packSummaries,
        (body) => createGame(env, body, client),
        (code, key, action) => env.GAMES.getByName(code).mcpAccess(bucket, key, action),
      )
    }
    if (url.pathname === '/api/join-address' && request.method === 'GET') {
      if (['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(url.hostname)) {
        if (!env.TRIVIA_LAN_IP) return json({ origin: null })
        url.hostname = env.TRIVIA_LAN_IP
      }
      return json({ origin: url.origin })
    }
    if (url.pathname === '/api/packs' && request.method === 'GET') return json(packSummaries)
    if (url.pathname === '/api/dev' && request.method === 'GET')
      return simEnabled(url, env) ? json({ enabled: true }) : failure('Not found', 404)
    if (url.pathname === '/api/games' && request.method === 'POST') {
      try {
        const body = createSchema.parse(await readJson(request, 400000))
        const result = await createGame(env, body, clientKey(request))
        return 'error' in result ? failure(result.error, result.status) : json(result, 201)
      } catch (error) {
        return failure(
          error instanceof z.ZodError ? error.issues[0].message : 'Invalid game configuration',
        )
      }
    }
    const route = /^\/api\/games\/([^/]+)\/(socket|join|recover|invite|status|pack|mcp)$/.exec(
      url.pathname,
    )
    if (!route || !codePattern.test(route[1])) return failure('Game endpoint not found', 404)
    if (route[2] === 'pack') {
      const token = bearer(request)
      if (request.method !== 'GET' || !token) return failure('Host access required', 403)
      const pack = await env.GAMES.getByName(route[1]).exportPack(await digest(token))
      return pack ? json(pack) : failure('Host access required', 403)
    }
    return env.GAMES.getByName(route[1]).fetch(request)
  },
} satisfies ExportedHandler<Env>
