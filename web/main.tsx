import { Component, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig, motion } from 'motion/react'
import type { SessionView } from '../server/app.ts'
import { api, message } from './api.ts'
import { Control } from './Control.tsx'
import { Deck } from './Deck.tsx'
import { Home } from './Home.tsx'
import { Panel, Shell, Top } from './Panel.tsx'
import { Review } from './Review.tsx'
import { Run } from './Run.tsx'
import { unlock } from './sound.ts'

/** Without this, one bug on a screen leaves an empty page. */
class Crash extends Component<{ children: ReactNode }> {
  state = { error: null as unknown }
  static getDerivedStateFromError = (error: unknown) => ({ error })
  render() {
    if (!this.state.error) return this.props.children
    return (
      <Shell kind="plain">
        <Panel as="main" area="main" role="alert" className="grid max-h-full w-[min(460px,100%)] gap-3.5 place-self-center overflow-y-auto p-6">
          <h1 className="head">This page has a problem</h1>
          <p>Your decisions are saved. If a deletion is running, it continues.</p>
          <p className="say quiet wrap-anywhere">{message(this.state.error)}</p>
          <Control tone="blue" onClick={() => location.reload()}>
            Load the page again
          </Control>
        </Panel>
      </Shell>
    )
  }
}

/** The swipe page before its round is there: its panels, still empty. */
const Opening = ({ onExit }: { onExit: () => void }) => (
  <Shell kind="swipe" top={<Top esc onBack={onExit} />}>
    <Panel as="aside" area="out" />
    <Panel as="main" area="stage" colour={null} className="p-(--pad)">
      <p className="text-[13px]" role="status">
        Loading…
      </p>
    </Panel>
    <Panel as="footer" area="bar" className="h-[calc(var(--h)+18px)]" />
    <Panel as="aside" area="in" />
  </Shell>
)

type Screen = 'home' | 'swipe' | 'review' | 'report'

/** The screen is in the address, so the back button of the browser works and a reload stays here. */
const onHash = (l: () => void) => {
  addEventListener('hashchange', l)
  return () => removeEventListener('hashchange', l)
}
const current = (): Screen => (['swipe', 'review', 'report'] as const).find((s) => `#${s}` === location.hash) ?? 'home'
const go = (screen: Screen) => {
  location.hash = screen === 'home' ? '' : screen
}

function App() {
  const screen = useSyncExternalStore(onHash, current)
  const [session, setSession] = useState<SessionView | null>(null)
  const [error, setError] = useState('')

  /** Runs inside the click on Start, so the browser allows sound afterwards. */
  async function open(filter?: object) {
    unlock()
    setError('')
    try {
      setSession(await api<SessionView>('session', filter))
      go('swipe')
    } catch (err) {
      setError(message(err))
      go('home')
    }
  }

  // A new screen starts at its top. The braces matter: scrollTo returns a promise in new browsers, and React would call it as a cleanup.
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [screen])

  useEffect(() => {
    // The next visit loads the newest state.
    if (screen !== 'swipe') return setSession(null)
    // After a reload or the forward button.
    if (!session) void open()
    setError('')
  }, [screen])

  function to(next: Screen) {
    unlock()
    setError('')
    go(next)
  }

  const home = () => to('home')
  return (
    // Only fades in. An old screen that fades out would still take keys and clicks.
    <motion.div key={screen} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
      {screen === 'review' ? (
        <Review onExit={home} onSwipe={() => open()} onRun={() => to('report')} />
      ) : screen === 'report' ? (
        <Run onExit={home} onReview={() => to('review')} />
      ) : screen === 'swipe' ? (
        session ? <Deck first={session} onExit={home} onReview={() => to('review')} /> : <Opening onExit={home} />
      ) : (
        <Home onOpen={open} onReview={() => to('review')} onRun={() => to('report')} error={error} />
      )}
    </motion.div>
  )
}

createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <Crash>
      <App />
    </Crash>
  </MotionConfig>,
)
