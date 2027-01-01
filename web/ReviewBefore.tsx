import { useState } from 'react'
import type { ReviewView } from '../server/app.ts'
import { Control, Field } from './Control.tsx'
import { Icon } from './Icon.tsx'
import { number, songs } from './measure.ts'
import { Panel, Sheet } from './Panel.tsx'
import { Fact, Ruled, Warn } from './ui.tsx'

/** How long the deletion takes, in minutes. */
const minutes = (n: number) => Math.max(1, Math.round((n * 1.2) / 60))
/** How long it takes until the backup would have all links. */
const wait = (view: ReviewView) => Math.ceil((view.noLinkYet * 5) / 60)

const warnings = ({ songs: list }: ReviewView) => {
  const last = list.filter((s) => s.lastVersion).length
  const trusted = list.filter((s) => s.trusted).length
  return [
    { n: last, text: 'no other version will be left', bad: true },
    { n: trusted, text: 'liked on both Spotify and YouTube', bad: false },
  ].filter((w) => w.n > 0)
}

type Props = {
  view: ReviewView
  /** Something runs: all controls are off. */
  off: boolean
  onAsk: () => void
  onTest: () => void
  onAllow: () => void
}

/** What I should know before I delete, and the one red control. Under 1,024 px only the controls are left, and they stay at the lower edge. */
export function ReviewBefore({ view, off, onAsk, onTest, onAllow }: Props) {
  const n = view.songs.length
  const list = warnings(view)
  return (
    <Panel as="aside" area="before" className="rv-before max-h-full overflow-y-auto p-(--pad) lg:flex lg:flex-col max-lg:sticky max-lg:bottom-(--out) max-lg:z-2 max-lg:p-3 lg:self-start">
      {/* With little room this part scrolls, and the controls below it stay in view. */}
      <div className="min-h-0 overflow-y-auto max-lg:hidden">
        <h2 className="head">Before you delete</h2>
        <p className="rv-hint say quiet mt-2 text-balance">Click a cover to listen again. Press Keep to take a song off the list.</p>
        <ul className="rv-lines">
          {list.map(({ n, text, bad }) => (
            <li key={text} className={bad ? 'text-warn' : undefined}>
              <Icon name="warn" />
              <span>
                <b>{songs(n)}:</b> {text}
              </span>
            </li>
          ))}
          {!list.length && <li className="quiet">No warnings.</li>}
        </ul>
        <Ruled>
          <Fact label="A backup is saved first">Titles, artists, links</Fact>
          {view.real && n > 0 && <Fact label="Deleting takes">About {number(minutes(n))} min</Fact>}
          {view.noLinkYet > 0 && (
            <Fact label="Without a link so far" warn>
              {songs(view.noLinkYet)}, wait about {number(wait(view))} min
            </Fact>
          )}
        </Ruled>
      </div>
      {view.real ? (
        <>
          <Control tone="red" wide className="rv-act" disabled={!n || off} onClick={onAsk}>
            Delete {songs(n)}…
          </Control>
          <Warn className="rv-last">You confirm once more. Then it can't be undone.</Warn>
        </>
      ) : (
        <>
          <p className="rv-off">
            <b className="font-bold">Deleting is off.</b> You can test first: the app checks every song and saves a backup, but deletes nothing.
          </p>
          <div className="rv-act grid gap-2 max-lg:sm:grid-cols-2">
            <Control tone="blue" wide disabled={!n || off} onClick={onTest}>
              Test with {songs(n)}
            </Control>
            <Control wide disabled={!n || off} onClick={onAllow}>
              Allow deleting
            </Control>
          </div>
        </>
      )}
    </Panel>
  )
}

/** The question before deleting. For many songs I have to type their number. */
export function ReviewAsk({ view, open, onClose, onDelete }: { view: ReviewView; open: boolean; onClose: () => void; onDelete: (typed: number) => void }) {
  const [typed, setTyped] = useState('')
  const n = view.songs.length
  const many = n > view.limit
  // 12,345 and 12345 are the same number.
  const right = !many || typed.trim().replaceAll(',', '') === String(n)
  const close = () => {
    setTyped('')
    onClose()
  }
  const go = () => {
    if (!right) return
    setTyped('')
    onDelete(n)
  }
  const list = warnings(view)
  return (
    <Sheet
      open={open}
      onClose={close}
      locked={many}
      className="rv-ask"
      title={`Delete ${songs(n)} from your library?`}
      actions={
        <>
          <Control onClick={close}>Cancel</Control>
          <Control tone="red" disabled={!right} onClick={go}>
            Delete {songs(n)}
          </Control>
        </>
      }
    >
      <Warn>This can't be undone. The songs also leave your playlists, iCloud and your iPhone.</Warn>
      {list.length > 0 && (
        <ul>
          {list.map((w) => (
            <li key={w.text}>
              <b>{number(w.n)}</b> {w.n === 1 ? 'song' : 'songs'}: {w.text}
            </li>
          ))}
        </ul>
      )}
      <p>A backup is saved first. Deleting takes about {number(minutes(n))} min.</p>
      {view.noLinkYet > 0 && (
        <Warn>
          {songs(view.noLinkYet)} without an Apple Music link so far. Wait about {number(wait(view))} min to get the links into the backup.
        </Warn>
      )}
      {many && (
        <>
          <p>
            This is more than {number(view.limit)} songs. Type {number(n)} to continue.
          </p>
          <Field above label="Number of songs" autoFocus inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
        </>
      )}
    </Sheet>
  )
}
