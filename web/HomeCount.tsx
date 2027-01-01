import { number } from './measure.ts'
import { cls, Numeral } from './ui.tsx'

/** A number that counts up once, in the room of its last value. So nothing beside it moves. Its size comes from `className`. */
export const Count = ({ value, className }: { value: number; className?: string }) => (
  <span className={cls('relative block w-fit', className)}>
    <span className="num invisible" aria-hidden>
      {number(value)}
    </span>
    <Numeral value={value} rise className="absolute top-0 left-0" />
  </span>
)
