// JXA, run by osascript. Reads whole columns at once: `track i of library playlist 1`
// also walks leftover records that are not in the library, so never read by index.
function run() {
  const tracks = Application('Music').libraryPlaylists[0].tracks
  const ids = tracks.persistentID()
  const columns = {
    title: tracks.name(),
    artist: tracks.artist(),
    album: tracks.album(),
    durationSec: tracks.duration(),
    year: tracks.year(),
    genre: tracks.genre(),
    starred: tracks.favorited(),
    cloudStatus: tracks.cloudStatus(),
  }
  return JSON.stringify({ ids, columns, idsAfter: tracks.persistentID() })
}
