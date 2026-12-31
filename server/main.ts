import { execFile } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.ts'
import { createClips } from './clips.ts'
import { openStore } from './db.ts'
import { FakeBridge, OsascriptBridge } from './music.ts'
import { loadSeed } from './seed.ts'

const PORT = Number(process.env.PORT ?? 4870)
const URL_ = `http://127.0.0.1:${PORT}`
const openBrowser = () => process.argv.includes('--no-open') || execFile('open', [URL_])

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const dist = new URL('../dist/', import.meta.url)
const files = new Map(
  readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => {
      const full = `${f.parentPath.replace(/\/$/, '')}/${f.name}`
      return [full.slice(fileURLToPath(dist).length - 1), { type: TYPES[extname(f.name)] ?? 'application/octet-stream', body: readFileSync(full) }]
    }),
)

// --fake: invented songs and their own database. Never touches Music or my real decisions.
const fake = process.argv.includes('--fake')
const seed = loadSeed(fake ? 'deck-seed.example.json' : undefined)
const bridge = fake
  ? new FakeBridge(
      seed
        .filter((s) => s.group !== 'duplicate')
        .map(({ likedOn, group, related, ...s }) => ({
          ...s,
          album: s.album ?? '',
          year: s.year ?? 0,
          starred: true,
          cloudStatus: 'subscription',
        })),
    )
  : new OsascriptBridge()

const data = fileURLToPath(new URL(fake ? '../data/fake/' : '../data/', import.meta.url))

const server = createServer()
server.on('error', async (err: NodeJS.ErrnoException) => {
  if (err.code !== 'EADDRINUSE') throw err
  const running = await fetch(`${URL_}/api/home`).then((r) => r.ok, () => false)
  if (running) {
    console.log(`Already running at ${URL_}`)
    openBrowser()
  } else {
    console.error(`Port ${PORT} is used by another program. Close it, or start with another one: PORT=4871 npm start`)
    process.exitCode = 1
  }
})
// Take the port first, so two copies never write to the same database.
server.listen(PORT, '127.0.0.1', async () => {
  const store = openStore(`${data}app.db`)
  const app = createApp({ store, bridge, seed, clips: createClips(store), files, backupRoot: `${data}backups`, phonePort: PORT })
  server.on('request', app.handle)
  await app.refresh()
  console.log(`Running at ${URL_}  (Ctrl+C stops it)`)
  openBrowser()
})
