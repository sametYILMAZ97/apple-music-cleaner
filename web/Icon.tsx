const PATHS = {
  remove: 'M6 6l12 12M18 6L6 18',
  keep: 'M5 12.5l4.5 4.5L19 7.5',
  later: 'M12 19V5M6 11l6-6 6 6',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8.5 6v12M15.5 6v12',
  forward: 'M4 6.5v11l7.5-5.5zM12.5 6.5v11L20 12z',
  music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM19 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z',
  back: 'M15 5l-7 7 7 7',
}

export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden>
    <path d={PATHS[name]} />
  </svg>
)
