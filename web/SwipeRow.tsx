import type { Decision } from '../server/deck.ts'
import { onPhone } from './api.ts'
import { Control, type Look } from './Control.tsx'
import { Icon } from './Icon.tsx'
import { Panel } from './Panel.tsx'

/** What a control of this page does. The keys use the same names. */
export type Deed = Decision | 'play' | 'skip' | 'full' | 'undo'
/** The state of a control and what it does. `on`: it can be used now. */
export type Use = (deed: Deed, on?: boolean) => { look?: Look; onClick: () => void; disabled: boolean }

type Props = { playing: boolean; canSkip: boolean; canUndo: boolean; use: Use }

/**
 * The row of controls under the stage. All are equally wide. Remove and Keep stand in the same line, under their own boxes.
 * One column has no boxes: the three sounds, and below them Undo, Remove, Later and Keep.
 */
export const SwipeRow = ({ playing, canSkip, canUndo, use }: Props) => (
  <Panel as="footer" area="bar" className="sp-bar">
    <Control keys="Z" aria-label="Undo" {...use('undo', canUndo)}>
      <Icon name="undo" />
      <span>Undo</span>
    </Control>
    <div>
      <Control keys="Space" {...use('play')}>{playing ? 'Pause' : 'Play'}</Control>
      <Control keys="F" aria-label="15 s forward" {...use('skip', canSkip)}>
        <span>
          15 s<span className="max-xl:hidden"> forward</span>
        </span>
      </Control>
      <Control keys="P" title={onPhone ? 'Plays in Music on your Mac' : 'Plays in Music'} {...use('full')}>Full song</Control>
    </div>
    <Control className="lg:hidden" tone="red" {...use('remove')}>Remove</Control>
    <Control keys="up" aria-label="Later" {...use('later')}>
      <Icon name="up" />
      <span>Later</span>
    </Control>
    <Control className="lg:hidden" tone="blue" {...use('keep')}>Keep</Control>
  </Panel>
)
