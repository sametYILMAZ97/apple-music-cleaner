// JXA, run by osascript. Reads where the player is now. Prints null when nothing plays or Music is closed.
function run() {
  const music = Application('Music')
  // Asking must never open Music.
  if (!music.running()) return 'null'
  try {
    const state = music.playerState()
    const seconds = music.playerPosition()
    if (state === 'stopped' || typeof seconds !== 'number') return 'null'
    const track = music.currentTrack
    return JSON.stringify({ songId: track.persistentID(), seconds, length: track.duration(), playing: state === 'playing' })
  } catch (err) {
    // -1728: the song ended between two questions, so there is no current song any more.
    if (err.errorNumber !== -1728) throw err
    return 'null'
  }
}
