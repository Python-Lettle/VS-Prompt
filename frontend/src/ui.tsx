import type { LucideIcon } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
export function Btn({
  icon: Icon,
  title,
  click,
  active,
  children,
  size = 16,
  cls = '',
}: {
  icon?: LucideIcon
  title: string
  click?: (e: MouseEvent<HTMLButtonElement>) => void
  active?: boolean
  children?: ReactNode
  size?: number
  cls?: string
}) {
  return (
    <button
      type="button"
      onClick={click}
      title={title}
      aria-label={title}
      className={'btn ' + (active ? 'on ' : '') + cls}
    >
      {Icon && <Icon size={size} />}
      {children}
    </button>
  )
}
export function Arrow({ closed }: { closed?: boolean }) {
  return closed ? <ChevronRight size={15} /> : <ChevronDown size={15} />
}
export function Logo() {
  return <img width={28} height={28} src="/logo.svg" alt="VS Prompt" />
}
