import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import '@fontsource/dm-serif-display/400.css'
import '@fontsource/dm-serif-display/400-italic.css'
import './style.css'
import { codePattern } from '../engine/protocol'
import { ConnectAi } from './connect-ai'
import { Display } from './display'
import { Home, HostSetup } from './home'
import { Host } from './host'
import { Play } from './play'

const [, role, rawCode] = location.pathname.split('/')
const code = rawCode?.toUpperCase() ?? ''
const valid = codePattern.test(code)
const page =
  role === 'connect-ai' ? (
    <ConnectAi />
  ) : role === 'host' ? (
    valid ? (
      <Host code={code} />
    ) : (
      <HostSetup />
    )
  ) : role === 'display' && valid ? (
    <Display code={code} />
  ) : role === 'play' && valid ? (
    <Play code={code} />
  ) : (
    <Home />
  )
createRoot(document.getElementById('root')!).render(page)
