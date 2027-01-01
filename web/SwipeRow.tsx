import type { Decision } from '../server/deck.ts'
import { onPhone } from './api.ts'
import { Control, type Look } from './Control.tsx'
import { Icon } from './Icon.tsx'

/** What a control of this row does. The keys of the page use the same names. */
export type Deed = Decision | 'play' | 'skip' | 'full' | 'undo'

type Props = {
  /** The round has a song on top. */
  open: boolean
  playing: boolean
  canSkip: boolean
  canUndo: boolean
  look: (deed: Deed) => Look | undefined
  onDeed: (deed: Deed) => void
}

/**
 * The row of controls. All are equally wide. Remove stands under the red zone, Keep under the blue one.
 * In one column: the three sounds, and below them Undo and the three throws.
 */
export function SwipeRow({ open, playing, canSkip, canUndo, look, onDeed }: Props) {
  const use = (deed: Deed, on = open) => ({ look: look(deed), onClick: () => onDeed(deed), disabled: !on })
  return (
    <footer className="sw-row">
      <div>
        <p className="caption rule">Throw left</p>
        <Control tone="red" keys="left" {...use('remove')}>Remove</Control>
      </div>
      <div className="sw-mid">
        <div className="sw-sound">
          <p className="caption rule">Sound</p>
          <div className="sw-set">
            <Control keys="Space" {...use('play')}>{playing ? 'Pause' : 'Play'}</Control>
            <Control keys="F" aria-label="15 seconds forward" {...use('skip', open && canSkip)}>
              <span>
                15 s<span className="max-lg:hidden"> forward</span>
              </span>
            </Control>
            <Control keys="P" title={onPhone ? 'Plays in Music on your Mac' : 'Plays in Music'} {...use('full')}>Full song</Control>
          </div>
        </div>
        <div className="sw-set">
          <div>
            <p className="caption rule">Last throw</p>
            <Control keys="Z" {...use('undo', canUndo)}>
              <Icon name="undo" className="size-5 lg:hidden" />
              <span className="max-lg:sr-only">Undo</span>
            </Control>
          </div>
          <div>
            <p className="caption rule">Throw up</p>
            <Control keys="up" {...use('later')}>
              <Icon name="up" className="size-5 lg:hidden" />
              <span className="max-lg:sr-only">Later</span>
            </Control>
          </div>
        </div>
      </div>
      <div>
        <p className="caption rule">Throw right</p>
        <Control tone="blue" keys="right" {...use('keep')}>Keep</Control>
      </div>
    </footer>
  )
}
