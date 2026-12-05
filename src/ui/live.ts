import { useCallback, useEffect, useRef, useState } from 'react'
import type { Command } from '../engine/protocol'
import type { ServerMessage, Snapshot } from '../engine/view'

export async function api<T>(endpoint: string, data?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = {}
  if (data !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch('/api/' + endpoint, {
    method: data === undefined ? 'GET' : 'POST',
    headers,
    body: data === undefined ? undefined : JSON.stringify(data),
    cache: 'no-store',
  })
  const result = await response.json()
  if (!response.ok) throw new Error((result as { error?: string }).error ?? 'Request failed')
  return result as T
}

const hostKey = (code: string) => 'trivia-host:' + code
const teamKey = (code: string) => 'trivia-team:' + code
export const readHost = (code: string) => localStorage.getItem(hostKey(code))
export const writeHost = (code: string, token: string) => {
  localStorage.setItem(hostKey(code), token)
  localStorage.setItem('trivia-last-host', code)
}
export type TeamSession = { token: string; recovery: string; teamId: string }
export const readTeam = (code: string): TeamSession | null => {
  try {
    const item = localStorage.getItem(teamKey(code))
    return item ? (JSON.parse(item) as TeamSession) : null
  } catch {
    return null
  }
}
export const writeTeam = (code: string, session: TeamSession | null) => {
  if (session) localStorage.setItem(teamKey(code), JSON.stringify(session))
  else localStorage.removeItem(teamKey(code))
}
export type Connection = 'connecting' | 'live' | 'retrying' | 'expired' | 'missing'
type TimedSnapshot = Snapshot & { receivedAt: number }
type Pending = { id: string; command: Command }

export function useRoom(code: string, token: string | null, enabled = true, monitor = false) {
  const [snapshot, setSnapshot] = useState<TimedSnapshot | null>(null)
  const [connection, setConnection] = useState<Connection>('connecting')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const socket = useRef<WebSocket | null>(null)
  const connected = useRef(false)
  const pending = useRef(new Map<string, Pending>())
  useEffect(() => {
    if (!enabled) return
    let stopped = false
    let retry: ReturnType<typeof setTimeout>
    let attempts = 0
    let lastSeen = 0
    let lastReply = Date.now()
    let lastState: Snapshot | undefined
    const outstanding = pending.current
    const connect = () => {
      if (stopped || !navigator.onLine) return
      const url = new URL('/api/games/' + code + '/socket', location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      const client = new WebSocket(url)
      socket.current = client
      lastReply = Date.now()
      client.addEventListener('open', () =>
        client.send(JSON.stringify({ kind: 'hello', token: token ?? undefined })),
      )
      client.addEventListener('message', (event) => {
        if (stopped || client !== socket.current) return
        if (typeof event.data !== 'string') return
        let message: ServerMessage
        try {
          message = JSON.parse(event.data) as ServerMessage
        } catch {
          reconnect()
          return
        }
        if (message.kind === 'pong') {
          lastReply = Date.now()
          if (message.version !== lastSeen) reconnect()
          return
        }
        if (message.kind === 'snapshot') {
          lastReply = Date.now()
          if (!connected.current || message.state.version >= lastSeen) {
            setSnapshot({ ...message.state, receivedAt: Date.now() })
            lastState = message.state
            lastSeen = message.state.version
          }
          if (!connected.current) {
            connected.current = true
            attempts = 0
            setConnection('live')
            for (const item of outstanding.values())
              client.send(JSON.stringify({ kind: 'command', ...item }))
          }
        } else if (message.kind === 'ack') {
          const command = outstanding.get(message.id)?.command
          outstanding.delete(message.id)
          setSending(outstanding.size > 0)
          const lostRace =
            command?.type === 'buzz' &&
            lastState?.question?.id === command.questionId &&
            !!lastState.activeBuzzer
          if (!message.ok && !lostRace) setError(message.error ?? 'Action rejected')
        } else setError(message.error)
      })
      client.addEventListener('close', async (event) => {
        if (stopped || client !== socket.current) return
        connected.current = false
        if (event.code === 4001 || event.code === 4002) {
          outstanding.clear()
          setSending(false)
          setConnection('expired')
          setError(event.reason || 'Access expired')
          return
        }
        setConnection('retrying')
        if (!navigator.onLine) return
        try {
          const response = await fetch('/api/games/' + code + '/status', { cache: 'no-store' })
          if (response.status === 404 && !stopped && socket.current === client) {
            setConnection('missing')
            return
          }
        } catch {
          /* Retry after transient network loss. */
        }
        if (!stopped && socket.current === client) {
          const delay = Math.min(12000, 450 * 2 ** Math.min(attempts++, 5))
          retry = setTimeout(connect, delay * (0.7 + Math.random() * 0.6))
        }
      })
    }
    const reconnect = () => {
      const current = socket.current
      socket.current = null
      connected.current = false
      setConnection('retrying')
      current?.close()
      clearTimeout(retry)
      retry = setTimeout(connect, 350)
    }
    const checkConnection = () => {
      const client = socket.current
      if (
        !client ||
        !navigator.onLine ||
        (client.readyState !== WebSocket.OPEN && client.readyState !== WebSocket.CONNECTING)
      )
        return
      if (Date.now() - lastReply >= 9000) {
        reconnect()
      } else if (connected.current && client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ kind: 'ping' }))
      }
    }
    const heartbeat = monitor ? setInterval(checkConnection, 3000) : undefined
    const offline = () => {
      const current = socket.current
      if (
        !current ||
        current.readyState === WebSocket.OPEN ||
        current.readyState === WebSocket.CONNECTING
      ) {
        connected.current = false
        setConnection('retrying')
        socket.current = null
        current?.close()
      }
    }
    const online = () => {
      const current = socket.current
      if (current?.readyState === WebSocket.OPEN || current?.readyState === WebSocket.CONNECTING)
        return
      clearTimeout(retry)
      connect()
    }
    window.addEventListener('offline', offline)
    window.addEventListener('online', online)
    if (navigator.onLine) connect()
    else offline()
    return () => {
      stopped = true
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', online)
      connected.current = false
      outstanding.clear()
      clearTimeout(retry)
      clearInterval(heartbeat)
      socket.current?.close()
      socket.current = null
    }
  }, [code, token, enabled, monitor])

  const send = useCallback((command: Command) => {
    const current = socket.current
    if (!connected.current || current?.readyState !== WebSocket.OPEN) {
      setError('Connection interrupted. Try again when you are live.')
      return false
    }
    setError('')
    const id = crypto.randomUUID ? crypto.randomUUID() : uuid()
    const item = { id, command }
    pending.current.set(id, item)
    setSending(true)
    current.send(JSON.stringify({ kind: 'command', ...item }))
    return true
  }, [])
  return { snapshot, connection, error, setError, send, sending }
}

function uuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const value = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20),
  ].join('-')
}

export function useCountdown(state: TimedSnapshot | null) {
  const [now, setNow] = useState(Date.now)
  const deadline = state?.timer.deadline
  useEffect(() => {
    if (!deadline) return
    const tick = () => setNow(Date.now())
    tick()
    const handle = setInterval(tick, 180)
    return () => clearInterval(handle)
  }, [deadline])
  return Math.ceil(
    Math.max(
      0,
      deadline
        ? deadline - state.serverTime - Math.max(0, now - state.receivedAt)
        : (state?.timer.remaining ?? 0),
    ) / 1000,
  )
}

export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !navigator.wakeLock) return
    let stopped = false
    let lock: WakeLockSentinel | undefined
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (stopped) await next.release()
        else lock = next
      } catch {
        /* Browser or device does not allow wake lock. */
      }
    }
    void acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release()
    }
  }, [enabled])
}

export async function copyText(value: string) {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(value)
      return
    } catch {
      /* Fall back on local HTTP. */
    }
  }
  const field = document.createElement('textarea')
  field.value = value
  field.style.position = 'fixed'
  field.style.opacity = '0'
  document.body.appendChild(field)
  field.select()
  const copied = document.execCommand('copy')
  field.remove()
  if (!copied) throw new Error('Select and copy the code manually')
}
