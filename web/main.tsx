import { Component, useLayoutEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { SessionView } from '../server/app.ts'
import { api, message } from './api.ts'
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
      <main className="home">
        <section className="empty" role="alert">
          <h1>This page has a problem</h1>
          <p>Your decisions are saved. If a deletion is running, it continues.</p>
          <p className="muted">{message(this.state.error)}</p>
          <button className="primary" onClick={() => location.reload()}>
            Load the page again
          </button>
        </section>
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
  if (screen === 'review') return <Review onExit={home} onRun={() => setScreen('run')} />
  if (screen === 'run') return <Run onExit={home} />
  if (session) return <Deck first={session} onExit={() => setSession(null)} onReview={review} />
  return <Home onOpen={open} onReview={review} onRun={() => setScreen('run')} error={error} />
}

createRoot(document.getElementById('root')!).render(
  <Crash>
    <App />
  </Crash>,
)
