import { useState, type ReactNode } from 'react'
import { renderSVG } from 'uqr'
import type { HomeView } from '../server/app.ts'
import { Sheet, Zone } from './Band.tsx'
import { Control, Switch } from './Control.tsx'
import { cls, Warn } from './ui.tsx'

const ROW = 'pt-[clamp(9px,1.4vh,14px)] max-lg:not-first:mt-[clamp(9px,1.4vh,14px)] max-lg:not-first:border-t xl:not-first:mt-[clamp(9px,1.4vh,14px)] xl:not-first:border-t border-hair'
const Row = ({ children }: { children: ReactNode }) => <div className={ROW}>{children}</div>

/** `onSet` sends a setting to the server. Its answer is the new state, or null after an error. */
type Props = { home: HomeView; busy: boolean; onSet: (path: string, body: object) => Promise<HomeView | null>; onRun: () => void }

/** The lower row of the start page, right. Only on the Mac. */
export function Settings({ home, busy, onSet, onRun }: Props) {
  const [sheet, setSheet] = useState(false)
  const code = home.phoneUrl && `data:image/svg+xml,${encodeURIComponent(renderSVG(home.phoneUrl, { border: 1 }))}`

  async function phone(on: boolean) {
    if (!on) setSheet(false)
    const now = await onSet('phone', { on })
    // The phone needs the code now.
    if (on && now?.phoneUrl) setSheet(true)
  }

  return (
    <Zone className="flex flex-col border-ink p-(--pad) max-xl:border-t xl:border-l">
      <h2 className="head">Settings</h2>
      {/* Two rows stay together at the top. */}
      <div className={cls('mt-3 flex flex-1 flex-col border-t-2 border-ink lg:max-xl:grid lg:max-xl:grid-cols-[1.15fr_1fr_1fr] lg:max-xl:gap-x-5', home.deleted > 0 && 'justify-between')}>
        <Row>
          <Switch className="wide" label="Swipe on your iPhone" on={!!home.phoneUrl} disabled={busy} onChange={phone} />
          {code ? (
            <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_var(--h)] items-center gap-3">
              <p className="small quiet text-pretty">On. Your iPhone can swipe, but not delete. Click the code to scan it.</p>
              <Control sq className="bg-white! p-0.75!" aria-label="Show the code for your iPhone" onClick={() => setSheet(true)}>
                <img className="size-full" src={code} alt="" />
              </Control>
            </div>
          ) : (
            <p className="small quiet mt-1.5">Off. Turn it on to see a QR code.</p>
          )}
        </Row>
        <Row>
          <Switch className="wide" label="Allow deleting" on={home.realDeletion} risk disabled={busy} onChange={(realDeletion) => onSet('settings', { realDeletion })} />
          {home.realDeletion ? (
            <Warn className="small mt-1.5 text-pretty">On. Marked songs can be deleted for good, after you confirm.</Warn>
          ) : (
            <p className="small quiet mt-1.5 text-pretty">Off. You can only test. Nothing can be deleted.</p>
          )}
        </Row>
        {home.deleted > 0 && (
          <Row>
            <Control wide end="right" onClick={onRun}>
              Last test or deletion
            </Control>
            <p className="small quiet mt-1.5">The result, and where the backup is.</p>
          </Row>
        )}
      </div>

      <Sheet
        open={sheet && !!code}
        onClose={() => setSheet(false)}
        title="Swipe on your iPhone"
        actions={
          <>
            <Control onClick={() => phone(false)}>Turn phone mode off</Control>
            <Control tone="ink" autoFocus onClick={() => setSheet(false)}>
              Done
            </Control>
          </>
        }
      >
        <img className="size-50 bg-white outline outline-edge" src={code ?? ''} alt="QR code for your iPhone" />
        <p>Scan this with your iPhone camera. Both devices must be on the same Wi-Fi. Keep the lid of your Mac open.</p>
        <p className="quiet">Anyone who scans it can swipe, but not delete. Turn phone mode off to lock the phone out.</p>
      </Sheet>
    </Zone>
  )
}
