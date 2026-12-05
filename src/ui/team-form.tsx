import { useState, type FormEvent } from 'react'
import { ArrowRight } from 'lucide-react'
import { avatars, colors, type TeamProfile } from '../engine/protocol'

export function TeamForm({
  onSubmit,
  busy = false,
  action = 'Join game',
  members = true,
}: {
  onSubmit: (profile: TeamProfile) => void
  busy?: boolean
  action?: string
  members?: boolean
}) {
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState<TeamProfile['avatar']>(avatars[0])
  const [color, setColor] = useState<TeamProfile['color']>(colors[0])
  const [list, setList] = useState('')
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    onSubmit({
      name: name.trim(),
      avatar,
      color,
      members: list
        .split(',')
        .map((item) => item.trim().slice(0, 28))
        .filter(Boolean)
        .slice(0, 12),
    })
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <label>
        Team name
        <input
          required
          maxLength={32}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="The Merry Elves"
          autoComplete="off"
        />
      </label>
      <fieldset>
        <legend>Team avatar</legend>
        <div className="avatar-options">
          {avatars.map((item) => (
            <button
              type="button"
              key={item}
              aria-pressed={avatar === item}
              onClick={() => setAvatar(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Team color</legend>
        <div className="color-options">
          {colors.map((item, index) => (
            <button
              type="button"
              key={item}
              aria-label={
                ['Cranberry', 'Evergreen', 'Gold', 'Blue', 'Purple', 'Orange', 'Teal', 'Pink'][
                  index
                ]
              }
              aria-pressed={color === item}
              onClick={() => setColor(item)}
              style={{ background: item }}
            />
          ))}
        </div>
      </fieldset>
      {members && (
        <label>
          Team members <small>(optional)</small>
          <input
            value={list}
            maxLength={350}
            onChange={(event) => setList(event.target.value)}
            placeholder="Names separated by commas"
          />
        </label>
      )}
      <button className="button primary" disabled={busy}>
        {busy ? 'Joining…' : action} <ArrowRight size={18} />
      </button>
    </form>
  )
}
