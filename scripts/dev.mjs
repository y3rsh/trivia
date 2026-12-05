import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const interfaces = Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
  (entries ?? [])
    .filter((entry) => entry.family === 'IPv4' && !entry.internal)
    .map((entry) => ({ name, address: entry.address })),
)
const physical = interfaces.filter((entry) =>
  /^(en\d|eth|wl|enp|ens|wi-fi|ethernet)/i.test(entry.name),
)
const candidates = physical.length ? physical : interfaces
const address =
  process.env.TRIVIA_LAN_IP ??
  candidates.find((entry) => entry.address.startsWith('192.168.'))?.address ??
  candidates[0]?.address
if (address && !interfaces.some((entry) => entry.address === address))
  throw new Error('TRIVIA_LAN_IP must match a local IPv4 interface.')
const args = process.argv.slice(2)
const bind = args.some((arg) => arg === '--ip' || arg.startsWith('--ip='))
  ? []
  : ['--ip', '0.0.0.0']
const child = spawn(
  process.execPath,
  [
    fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url)),
    'dev',
    ...bind,
    ...args,
    ...(address ? ['--var', 'TRIVIA_LAN_IP:' + address] : []),
  ],
  { stdio: 'inherit' },
)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
child.on('exit', (code) => {
  process.exitCode = code ?? 0
})
