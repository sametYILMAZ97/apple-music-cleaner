import { useState } from 'react'

/** The same song always gets the same colour. */
export function hue(id: string) {
  let sum = 0
  for (const c of id) sum = (sum * 31 + c.charCodeAt(0)) % 360
  return sum
}

type Props = { id: string; src?: string | null; small?: boolean; playing?: boolean; className?: string }

/** The artwork, or a coloured sleeve with its record when there is none. */
export function Cover({ id, src, small = false, playing = false, className = '' }: Props) {
  const [broken, setBroken] = useState(false)
  if (src && !broken) {
    const url = small ? src.replace('600x600bb', '120x120bb') : src
    return <img className={`absolute inset-0 size-full object-cover ${className}`} src={url} alt="" draggable={false} loading={small ? 'lazy' : undefined} onError={() => setBroken(true)} />
  }
  const h = hue(id)
  return (
    <span className={`@container-size absolute inset-0 grid place-items-center overflow-hidden ${className}`} style={{ background: `oklch(0.46 0.12 ${h})` }}>
      {/* Sized by the shorter side. A height with a maximum width is not round in tall windows, and Safari moves it off centre. */}
      <span className={`vinyl grid place-items-center ${small ? 'size-[80cqmin]' : 'size-[74cqmin]'} ${playing ? 'animate-turn motion-reduce:animate-none' : ''}`}>
        <span className="size-[36%] rounded-full" style={{ background: `oklch(0.8 0.13 ${h})` }} />
      </span>
    </span>
  )
}
