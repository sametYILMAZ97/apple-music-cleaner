import type { HomeView } from '../server/app.ts'
import { onPhone } from './api.ts'
import { Control, Led } from './Control.tsx'
import { songs } from './measure.ts'
import { Bay, Panel } from './Panel.tsx'
import { RemovedBox } from './RemovedBox.tsx'

/** All marked songs in the grey box. In one column there is no box, only the count and the control. */
export function Marked({ home, onReview }: { home: HomeView; onReview: () => void }) {
  const line = !home.marked ? 'Swipe left on a song to mark it.' : onPhone ? 'Check the list on your Mac.' : 'Not deleted yet.'
  // The phone may not open the list.
  const check = home.marked > 0 && !onPhone && (
    <Control end="right" wide onClick={onReview}>
      Check the list
    </Control>
  )
  return (
    <>
      <Bay large area="marked" name="Songs marked" value={home.marked} line={line} action={check} className="max-lg:hidden">
        <RemovedBox songs={home.markedDiscs} />
      </Bay>
      <Panel as="aside" area="marked" className="grid gap-3 lg:hidden">
        <div>
          <h2 className="head s flex items-center gap-2.5">
            <Led tone={home.marked ? 'red' : undefined} />
            {songs(home.marked)} marked
          </h2>
          <p className="say mt-1">{line}</p>
        </div>
        {check}
      </Panel>
    </>
  )
}
