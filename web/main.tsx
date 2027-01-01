import { Component, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig, motion } from 'motion/react'
import type { SessionView } from '../server/app.ts'
import { api, message } from './api.ts'
import { Band, Page, Strips, Zone } from './Band.tsx'
import { Control } from './Control.tsx'
import { Deck } from './Deck.tsx'
import { Home } from './Home.tsx'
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
      <Page kind="plain">
        <Band />
        <Strips />
        <Zone as="main" role="alert" className="grid content-center justify-items-start gap-4 overflow-y-auto p-(--pad)">
          <h1 className="poster text-[clamp(40px,7vw,110px)] text-balance">This page has a problem</h1>
          <p className="max-w-[46ch] font-display text-[clamp(19px,1.7vw,26px)] leading-tight font-bold">Your decisions are saved. If a deletion is running, it continues.</p>
          <p className="small quiet max-w-[80ch] wrap-anywhere">{message(this.state.error)}</p>
          <Control tone="ink" end="right" className="mt-2 w-75 max-w-full" onClick={() => location.reload()}>
            Load the page again
          </Control>
        </Zone>
      </Page>
    )
  }
}

/** The swipe page before its round is there: the zones in their colours, still empty. */
const Opening = ({ onExit }: { onExit: () => void }) => (
  <Page kind="swipe" colour={null}>
    <Band esc onBack={onExit} />
    <Strips />
    <Zone as="aside" tone="red" className="side" />
    <Zone as="main" tone="tint" className="p-(--pad)">
      <p className="small quiet" role="status">
        Loading…
      </p>
    </Zone>
    <Zone as="aside" tone="blue" className="side" />
  </Page>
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
