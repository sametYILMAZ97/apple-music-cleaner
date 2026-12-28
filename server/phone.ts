import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type RequestListener, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { networkInterfaces } from 'node:os'

/** The Mac's address on the home network. en0 is Wi-Fi on a MacBook. */
export function lanAddress(): string | undefined {
  const all = networkInterfaces()
  return [...(all.en0 ?? []), ...Object.values(all).flatMap((list) => list ?? [])].find(
    (a) => a.family === 'IPv4' && !a.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address),
  )?.address
}

/**
 * A second server for the phone, only while phone mode is on. Everything that comes in here is "phone",
 * whatever the request says. The Mac server stays on 127.0.0.1.
 */
export function createPhone(handle: RequestListener, port: number, address = lanAddress) {
  let server: Server | undefined
  let awake: ChildProcess | undefined
  let url: string | null = null

  return {
    url: () => url,

    async start() {
      if (server) return
      const ip = address()
      if (!ip) throw new Error('This Mac has no Wi-Fi address. Connect it to Wi-Fi first.')
      const token = randomBytes(24).toString('base64url')
      const isToken = (value: string | null | undefined) => {
        // Counted in bytes: timingSafeEqual throws when they differ, and that would end the app.
        const given = Buffer.from(value ?? '')
        return given.length === token.length && timingSafeEqual(given, Buffer.from(token))
      }

      let host = ''
      const next = createServer((req, res) => {
        const refuse = () =>
          res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Scan the QR code on your Mac again.')
        if (req.headers.host !== host) return refuse()
        // Not `new URL`: it throws on malformed addresses, and that would end the app.
        const [path, query] = (req.url ?? '/').split('?')
        if (path === '/' && isToken(new URLSearchParams(query).get('token'))) {
          // The redirect takes the token out of the address bar and the history.
          return res
            .writeHead(303, { location: '/', 'set-cookie': `token=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`, 'cache-control': 'no-store' })
            .end()
        }
        if (!isToken(req.headers.cookie?.match(/(?:^|;\s*)token=([\w-]+)/)?.[1])) return refuse()
        handle(req, res)
      })
      next.listen(port, ip)
      await once(next, 'listening')
      server = next
      host = `${ip}:${(next.address() as AddressInfo).port}`
      url = `http://${host}/?token=${token}`
      // Keeps the Mac awake while the lid is open. Ends with this process.
      awake = spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' }).on('error', () => {})
    },

    stop() {
      awake?.kill()
      server?.close()
      server?.closeAllConnections()
      server = undefined
      url = null
    },
  }
}
