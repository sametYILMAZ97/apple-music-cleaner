import { useEffect, useState } from 'react'
import type { RunView } from '../server/app.ts'
import type { ReportItem } from '../server/batch.ts'
import { api, message } from './api.ts'
import { Icon } from './Icon.tsx'
import { Ring } from './Ring.tsx'
import { count } from './Review.tsx'

type ListProps = { title: string; items: ReportItem[]; icon: 'keep' | 'remove' | 'undo' | 'later' }

function List({ title, items, icon }: ListProps) {
  if (!items.length) return null
  return (
    <>
      <h2>
        {title} <span className="muted">{items.length}</span>
      </h2>
      <ul className={`report ${icon}`}>
        {items.map((i) => (
          <li key={i.songId}>
            <Icon name={icon} />
            <span>
              <b>{i.title}</b>
              <span className="muted">{i.artist}</span>
              {i.note && <span className="warn">{i.note}</span>}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Progress and report of the last run, dry or real. */
export function Run({ onExit }: { onExit: () => void }) {
  const [run, setRun] = useState<RunView | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let left = false
    let timer = 0
    const poll = async () => {
      let again = true
      try {
        const next = await api<RunView>('run')
        if (left) return
        setRun(next)
        setError('')
        again = next.status === 'running'
      } catch (err) {
        if (!left) setError(message(err))
      }
      if (again && !left) timer = window.setTimeout(poll, 700)
    }
    void poll()
    return () => {
      left = true
      clearTimeout(timer)
    }
  }, [tick])

  async function act(path: string) {
    setBusy(true)
    try {
      await api(path, {})
      setTick((t) => t + 1)
    } catch (err) {
      setError(message(err))
    }
    setBusy(false)
  }

  if (!run) return <main className="review">{error ? <p role="alert">{error}</p> : <p>Loading…</p>}</main>

  const by = (...states: ReportItem['state'][]) => run.items.filter((i) => states.includes(i.state))
  const deleted = by('deleted')
  const failed = by('failed')
  const open = by('planned', 'unstarred')
  const total = run.items.length

  if (run.status === 'running') {
    return (
      <main className="review">
        <h1>{run.dry ? `Checking ${count(total)}…` : `Deleting ${count(total)}…`}</h1>
        {error && <p role="alert">{error}</p>}
        {run.dry ? (
          <p className="muted">Nothing gets deleted.</p>
        ) : (
          <>
            <Ring value={total - open.length} max={total} label="Deletion progress">
              <b>{total - open.length}</b>
              <span>of {count(total)}</span>
            </Ring>
            <p role="status" className="center">
              {deleted.length} deleted, {failed.length} skipped, {open.length} left
            </p>
            <p className="muted">Don't change your library in Music now. You can close this tab, but keep the app running.</p>
          </>
        )}
        <button onClick={() => act('run/stop')} disabled={busy || run.stopping}>
          {run.stopping ? 'Stopping after this song…' : 'Stop'}
        </button>
      </main>
    )
  }

  const stopped = run.status === 'stopped'
  const name = run.dry ? 'Dry run' : 'Deletion'
  return (
    <main className="review">
      <header>
        <button className="round" onClick={onExit} aria-label="Back">
          <Icon name="back" />
        </button>
        <h1>
          {name} {stopped ? 'stopped' : 'finished'}
        </h1>
      </header>
      {error && <p role="alert">{error}</p>}
      {run.problem && (
        <p className="notice" role="alert">
          {run.problem}
        </p>
      )}
      {run.dry && <p>Nothing was deleted and no star was removed.</p>}
      <dl className="stats">
        <div>
          <dt>{run.dry ? 'Would be deleted' : 'Deleted'}</dt>
          <dd>{run.dry ? open.length : deleted.length}</dd>
        </div>
        <div>
          <dt>{run.dry ? 'Would be skipped' : 'Skipped'}</dt>
          <dd>{failed.length}</dd>
        </div>
        <div>
          <dt>Library before</dt>
          <dd>{run.countBefore ?? '?'}</dd>
        </div>
        <div>
          <dt>{run.dry ? 'After a real deletion' : 'Library after'}</dt>
          <dd>{run.countAfter === null ? '?' : run.dry ? run.countAfter - open.length : run.countAfter}</dd>
        </div>
      </dl>
      {!run.dry && deleted.length > 0 && (
        <p>iCloud can bring deleted songs back. Keep the app running: it looks again after 5 minutes and puts them back in your review list.</p>
      )}
      <p>
        <span className="muted">Backup folder:</span> <span className="path">{run.backupDir ?? 'not saved'}</span>
      </p>
      {run.withoutLink > 0 && (
        <p className="warn">⚠ {count(run.withoutLink)} without an Apple Music link. The title, artist and album are saved.</p>
      )}

      {stopped && !run.dry && (
        <div className="actions">
          <button onClick={() => act('run/cancel')} disabled={busy}>
            Keep the other {open.length}
          </button>
          <button className="danger" onClick={() => act('run/continue')} disabled={busy}>
            Delete the other {open.length}
          </button>
        </div>
      )}

      <List title="Skipped" items={failed} icon="undo" />
      <List title="Deleted" items={deleted} icon="remove" />
      <List title={run.dry ? 'Would be deleted' : 'Not deleted yet'} items={open} icon="later" />
      <button className={stopped && !run.dry ? '' : 'primary'} onClick={onExit}>
        Done
      </button>
    </main>
  )
}
