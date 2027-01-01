import { useState } from 'react'
import { renderSVG } from 'uqr'
import type { HomeView } from '../server/app.ts'
import { Control, Switch } from './Control.tsx'
import { Panel, Sheet } from './Panel.tsx'
import { Warn } from './ui.tsx'

/** `onSet` sends a setting to the server. Its answer is the new state, or null after an error. */
type Props = { home: HomeView; busy: boolean; onSet: (path: string, body: object) => Promise<HomeView | null>; onRun: () => void }

/** The lower panel of the right column. Only on the Mac. */
export function Settings({ home, busy, onSet, onRun }: Props) {
  const [sheet, setSheet] = useState(false)
  const code = home.phoneUrl && `data:image/svg+xml,${encodeURIComponent(renderSVG(home.phoneUrl, { border: 1 }))}`

  // Only `aria-disabled` while a request runs: a switch that is off would lose the focus of the keyboard.
  const wait = { 'aria-disabled': busy }

  async function phone(on: boolean) {
    if (!on) setSheet(false)
    const now = await onSet('phone', { on })
    // The phone needs the code now.
    if (on && now?.phoneUrl) setSheet(true)
  }

  return (
    <Panel area="settings" className="st-settings">
      <h2 className="head s">Settings</h2>
      <div>
        <Switch label="Swipe on your iPhone" on={!!home.phoneUrl} {...wait} onChange={(on) => busy || phone(on)} />
        {code ? (
          <div className="flex items-center justify-between gap-2.5">
            <p className="say quiet">On. Your iPhone can swipe, but not delete. Click the code to scan it.</p>
            <Control sq className="bg-white! p-0.75!" aria-label="Show the code for your iPhone" onClick={() => setSheet(true)}>
              <img className="size-full" src={code} alt="" />
            </Control>
          </div>
        ) : (
          <p className="say quiet">Off. Turn it on to see a QR code.</p>
        )}
      </div>
      <div>
        <Switch label="Allow deleting" on={home.realDeletion} risk {...wait} onChange={(realDeletion) => busy || onSet('settings', { realDeletion })} />
        {home.realDeletion ? <Warn className="say">On. Marked songs can be deleted for good, after you confirm.</Warn> : <p className="say quiet">Off. You can only test. Nothing can be deleted.</p>}
      </div>
      {home.deleted > 0 && (
        <div>
          <p className="say quiet">The result, and where the backup is.</p>
          <Control wide end="right" onClick={onRun}>
            Last test or deletion
          </Control>
        </div>
      )}

      <Sheet
        open={sheet && !!code}
        onClose={() => setSheet(false)}
        title="Swipe on your iPhone"
        actions={
          <>
            <Control onClick={() => phone(false)}>Turn phone mode off</Control>
            <Control tone="blue" autoFocus onClick={() => setSheet(false)}>
              Done
            </Control>
          </>
        }
      >
        <img className="size-50 bg-white outline outline-line" src={code ?? ''} alt="QR code for your iPhone" />
        <p>Scan this with your iPhone camera. Both devices must be on the same Wi-Fi. Keep the lid of your Mac open.</p>
        <p className="quiet">Anyone who scans it can swipe, but not delete. Turn phone mode off to lock the phone out.</p>
      </Sheet>
    </Panel>
  )
}
