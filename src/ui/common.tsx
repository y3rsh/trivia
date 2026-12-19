import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, Check, Copy, Radio, Sparkles } from 'lucide-react'
import QRCode from 'qrcode'
import { type Snapshot } from '../engine/view'
import type { Theme } from '../engine/protocol'
import { copyText, type Connection } from './live'

export function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <a href="/" aria-label="EasyTrivia home" className={'brand' + (dark ? ' brand-dark' : '')}>
      <span className="brand-mark">
        <Sparkles size={19} strokeWidth={1.85} />
      </span>
      <span>EasyTrivia</span>
    </a>
  )
}
export function Header({ label, children }: { label?: string; children?: ReactNode }) {
  return (
    <header className="site-header">
      <Brand dark />
      {label && <span className="header-label">{label}</span>}
      <nav>{children}</nav>
    </header>
  )
}
export function BackHome() {
  return (
    <a className="text-link" href="/">
      <ArrowLeft size={16} /> Home
    </a>
  )
}
export function Notice({ children }: { children?: ReactNode }) {
  return children ? (
    <p className="notice" role="alert">
      {children}
    </p>
  ) : null
}
export function Status({ connection }: { connection: Connection }) {
  const labels = {
    connecting: 'Connecting',
    live: 'Live',
    retrying: 'Reconnecting',
    expired: 'Disconnected',
    missing: 'Game not found',
  }
  return (
    <span className={'connection ' + connection} role="status">
      <Radio size={14} /> {labels[connection]}
    </span>
  )
}
export function ThemeFrame({
  theme,
  className = '',
  children,
}: {
  theme: Theme
  className?: string
  children: ReactNode
}) {
  return (
    <div data-theme={theme} className={'themed ' + className}>
      {children}
    </div>
  )
}
export function Snow() {
  return (
    <div aria-hidden="true" className="snow">
      {Array.from({ length: 25 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 37) % 101) + '%',
            animationDelay: -((i * 17) % 29) + 's',
            animationDuration: 12 + ((i * 13) % 22) + 's',
            opacity: 0.2 + (i % 5) * 0.12,
            width: 2 + (i % 4) + 'px',
          }}
        />
      ))}
    </div>
  )
}
export function useQr(value: string) {
  const [image, setImage] = useState('')
  useEffect(() => {
    let mounted = true
    if (!value) return
    QRCode.toDataURL(value, {
      margin: 2,
      width: 320,
      errorCorrectionLevel: 'M',
      color: { dark: '#132b25', light: '#fffaf0' },
    })
      .then((result) => {
        if (mounted) setImage(result)
      })
      .catch(() => {
        if (mounted) setImage('')
      })
    return () => {
      mounted = false
    }
  }, [value])
  return image
}
export function JoinBadge({ code, copy = false }: { code: string; copy?: boolean }) {
  const [origin, setOrigin] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let active = true
    fetch('/api/join-address')
      .then((response) => response.json())
      .then((data) => {
        if (active) setOrigin((data as { origin: string | null }).origin)
      })
      .catch(() => {
        if (active) setOrigin(null)
      })
    return () => {
      active = false
    }
  }, [])
  const link = origin ? new URL('/play/' + code, origin) : null
  const image = useQr(link?.href ?? '')
  return (
    <section className="join-badge" aria-label="Join this game">
      {image && <img src={image} alt="Scan this QR code to join" width="320" height="320" />}
      <div>
        <p className="eyebrow">Scan to join</p>
        <strong className="join-code">{code}</strong>
        <span>
          {link
            ? link.href
            : origin === undefined
              ? 'Finding join address…'
              : 'Connect the host to Wi-Fi and restart pnpm dev to generate a phone link.'}
        </span>
        {copy && link && <CopyButton value={link.href} text="Copy join link" />}
      </div>
    </section>
  )
}
export function CopyButton({ value, text = 'Copy' }: { value: string; text?: string }) {
  const [result, setResult] = useState('')
  return (
    <button
      type="button"
      className="button small secondary"
      onClick={async () => {
        try {
          await copyText(value)
          setResult('Copied')
        } catch {
          setResult('Copy unavailable')
        }
      }}
    >
      {result === 'Copied' ? <Check size={15} /> : <Copy size={15} />}
      {result || text}
    </button>
  )
}
export function Timer({ seconds, deadline }: { seconds: number; deadline: number | null }) {
  return (
    <span
      className={'timer' + (deadline && seconds <= 5 ? ' urgent' : '')}
      aria-label={seconds + ' seconds remaining'}
    >
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  )
}
export function Scores({ teams, stage = false }: { teams: Snapshot['teams']; stage?: boolean }) {
  const rows = useRef(new Map<string, HTMLLIElement>())
  const previous = useRef(new Map<string, DOMRect>())
  useLayoutEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const positions = new Map<string, DOMRect>()
    for (const [id, row] of rows.current) {
      // Measure the destination even when another snapshot arrives mid-move.
      for (const animation of row.getAnimations()) animation.cancel()
      const position = row.getBoundingClientRect()
      const before = previous.current.get(id)
      positions.set(id, position)
      if (before && !reduce && (before.top !== position.top || before.left !== position.left)) {
        row.animate(
          [
            {
              transform:
                'translate(' +
                (before.left - position.left) +
                'px,' +
                (before.top - position.top) +
                'px)',
            },
            { transform: 'none' },
          ],
          { duration: 320, easing: 'ease-out' },
        )
      }
    }
    previous.current = positions
  }, [teams])
  if (!teams.length) return <p className="muted">No teams have joined yet.</p>
  return (
    <ol className={stage ? 'stage-scores' : 'score-list'}>
      {teams.map((team, i) => (
        <li
          key={team.id}
          ref={(node) => {
            if (node) rows.current.set(team.id, node)
            else rows.current.delete(team.id)
          }}
          style={{ '--team': team.color } as React.CSSProperties}
        >
          <span className="score-rank">
            {i > 0 && teams[i - 1].score === team.score ? '' : i + 1}
          </span>
          <span className="team-avatar">{team.avatar}</span>
          <span className="score-team">{team.name}</span>
          <strong key={team.score} className="score-pop">
            {team.score.toLocaleString()}
          </strong>
        </li>
      ))}
    </ol>
  )
}
export function Board({
  round,
  onSelect,
  canSelect,
}: {
  round: NonNullable<Snapshot['round']>
  onSelect?: (id: string) => void
  canSelect?: boolean
}) {
  return (
    <div className="board-scroll">
      <div
        className="board-grid"
        style={{ '--categories': round.categories.length } as React.CSSProperties}
      >
        {round.categories.map((category) => (
          <div className="board-column" key={category}>
            <h3>{category}</h3>
            {round.questions
              .filter((question) => question.category === category)
              .map((question) => (
                <button
                  key={question.id}
                  disabled={question.used || !canSelect}
                  onClick={() => onSelect?.(question.id)}
                  aria-label={
                    category +
                    ' for ' +
                    question.points +
                    (question.used ? ', used' : question.bonus ? ', bonus' : '')
                  }
                >
                  {question.used ? '—' : question.bonus ? '✦ ' + question.points : question.points}
                </button>
              ))}
          </div>
        ))}
      </div>
    </div>
  )
}
