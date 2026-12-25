import { Component, useLayoutEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig, motion } from 'motion/react'
import type { SessionView } from '../server/app.ts'
import { api, message } from './api.ts'
import { Deck } from './Deck.tsx'
import { Home } from './Home.tsx'
import { Review } from './Review.tsx'
import { Run } from './Run.tsx'
import { unlock } from './sound.ts'
import { Button, Empty } from './ui.tsx'

/** Without this, one bug on a screen leaves an empty page. */
class Crash extends Component<{ children: ReactNode }> {
  state = { error: null as unknown }
  static getDerivedStateFromError = (error: unknown) => ({ error })
  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="mx-auto max-w-md" role="alert">
        <Empty title="This page has a problem">
          <p>Your decisions are saved. If a deletion is running, it continues.</p>
          <p className="text-muted">{message(this.state.error)}</p>
          <Button kind="primary" className="mt-3" onClick={() => location.reload()}>
            Load the page again
          </Button>
        </Empty>
      </main>
    )
  }
}

function App() {
  const [session, setSession] = useState<SessionView | null>(null)
  const [screen, setScreen] = useState<'home' | 'review' | 'run'>('home')
  const [error, setError] = useState('')

  // A new screen starts at its top. The braces matter: scrollTo returns a promise in new browsers, and React would call it as a cleanup.
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [screen, !session])

  /** Runs inside the click on Start, so the browser allows sound afterwards. */
  async function open(filter?: object) {
    unlock()
    setError('')
    try {
      setSession(await api<SessionView>('session', filter))
    } catch (err) {
      setError(message(err))
    }
  }

  function review() {
    unlock()
    setSession(null)
    setScreen('review')
  }

  const home = () => setScreen('home')
  const shown = screen === 'home' && session ? 'deck' : screen
  return (
    // Only fades in. An old screen that fades out would still take keys and clicks.
    <motion.div key={shown} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
      {screen === 'review' ? (
        <Review onExit={home} onRun={() => setScreen('run')} />
      ) : screen === 'run' ? (
        <Run onExit={home} />
      ) : session ? (
        <Deck first={session} onExit={() => setSession(null)} onReview={review} />
      ) : (
        <Home onOpen={open} onReview={review} onRun={() => setScreen('run')} error={error} />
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
