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
    <span className={`absolute inset-0 grid place-items-center overflow-hidden ${className}`} style={{ background: `oklch(0.46 0.12 ${h})` }}>
      <span className={`vinyl grid aspect-square place-items-center ${small ? 'h-4/5' : 'h-[72%] max-w-[80%]'} ${playing ? 'animate-turn motion-reduce:animate-none' : ''}`}>
        <span className="aspect-square h-[36%] rounded-full" style={{ background: `oklch(0.8 0.13 ${h})` }} />
      </span>
    </span>
  )
}
