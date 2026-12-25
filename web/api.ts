/** The phone never uses localhost. This only changes what is shown: the server decides what the phone may do. */
export const onPhone = !['localhost', '127.0.0.1'].includes(location.hostname)

export async function api<T>(path: string, body?: object): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api/${path}`, body && { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  } catch {
    throw new Error(
      onPhone
        ? "I can't reach your Mac. Check that it's awake, on the same Wi-Fi, and that phone mode is on."
        : 'The app is not running. Start it again with npm start.',
    )
  }
  if (!res.headers.get('content-type')?.includes('json')) throw new Error(await res.text())
  const data = await res.json()
  if (!res.ok) throw new Error(data.error)
  return data
}

export const message = (err: unknown) => (err instanceof Error ? err.message : String(err))

/** Calls back when the other device changed something, and after a lost connection. */
export function onChange(callback: () => void) {
  const events = new EventSource('/api/events')
  events.onmessage = callback
  events.onopen = callback
  // Safari can miss a dead connection after the phone was locked.
  const shown = () => document.visibilityState === 'visible' && callback()
  document.addEventListener('visibilitychange', shown)
  return () => {
    events.close()
    document.removeEventListener('visibilitychange', shown)
  }
}
