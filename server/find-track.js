// JXA, run by osascript. Reads one song by persistent ID. Prints null if it is not in the library.
function run([id]) {
  for (let tries = 1; ; tries++) {
    try {
      const found = Application('Music').libraryPlaylists[0].tracks.whose({ persistentID: id })()
      if (found.length > 1) throw new Error(`Music has ${found.length} songs with the ID ${id}.`)
      const [track] = found
      return JSON.stringify(track ? { title: track.name(), artist: track.artist(), starred: track.favorited() } : null)
    } catch (err) {
      // -1728: a song that is just being deleted can still be found, but not read. Look again.
      if (err.errorNumber !== -1728 || tries === 5) throw err
      delay(0.2)
    }
  }
}
