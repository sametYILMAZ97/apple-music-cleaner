# Apple Music Cleaner

Swipe through your Apple Music library on a Mac. Right keeps a song, left marks it for deletion, up decides later. You review the list before anything is deleted.

> [!WARNING]
> Real deletion can't be undone. A deleted song also leaves your playlists, iCloud and your iPhone. It is off by default. Start with a few songs, and use this at your own risk.

## Start

You need macOS with the Music app and Node 24 or newer.

```sh
npm install
npm start
```

The app opens at http://127.0.0.1:4870. macOS asks once if your terminal may control Music.

To try it with invented songs, without touching Music:

```sh
npm start -- --fake
```

## How it works

- **Preview:** each record plays a 30-second preview from the iTunes Search API. Songs without a preview play in Music. The search uses the Turkish store first, then the US store (see `server/clips.ts`).
- **Test first:** until you press **Allow deleting**, the app only checks the marked songs and saves a backup. It asks once more before it deletes.
- **Backup:** titles, artists, albums, lengths and Apple Music links are saved to `data/backups` before every run.
- **Deletion:** one song at a time. The app removes the star, checks, deletes and checks again. Every 25 songs it compares the whole library, and it stops at the first unexpected result.
- **Rounds:** you swipe 50 songs at a time, or choose other songs and another number. Your place is saved, and you can undo.
- **After a crash or stop:** you choose whether to continue or keep the rest.
- **Phone mode:** scan the QR code to swipe on your iPhone in the same Wi-Fi. The phone can't delete. The connection is not encrypted, so use it only in a network you trust.

Music is controlled through AppleScript. Your decisions and backups stay in the `data` folder on your Mac. To find previews, song titles and artists are sent to Apple's iTunes Search API.

iCloud can bring back a deleted song a few minutes later. The app looks again 5 minutes after a deletion and at every start, and puts the song back in the review list.

## Optional song list

Put a `deck-seed.json` next to `package.json` to sort songs into groups like "new", "to check" and "trusted". [`deck-seed.example.json`](deck-seed.example.json) shows the format. The IDs are the persistent IDs from Music. `npm run check` compares the list with your library.

## Development

```sh
npm test
npm run typecheck
```

The pages use React, [Tailwind CSS](https://tailwindcss.com) and [Motion](https://motion.dev). The broken records fall with [Matter.js](https://brm.io/matter-js/), see `web/physics.ts`. Words and big numbers use the font [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) (SIL Open Font License), which comes from npm. Measured numbers, like times and counts in a table, use DIN Alternate, which every Mac has. On other devices they use Bricolage Grotesque too. Colours and shared styles are in `web/style.css`. All buttons, switches and fields are one control, see `web/Control.tsx`. The page with its zones, the band at the top, notices and dialogs are in `web/Band.tsx`.

## License

[MIT](LICENSE)
