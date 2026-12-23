import { useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import { Btn, Arrow } from './ui'
import { copy } from './store'
import Diagram from './Diagram'
import type { ThemedToken } from 'shiki'
async function highlight(value: string, lang: string) {
  const { codeToTokens } = await import('shiki/bundle/web')
  return (await codeToTokens(value, { lang: lang as 'python', theme: 'github-dark' })).tokens
}
export function Code({
  value,
  lang,
  closed,
  toggle,
}: {
  value: string
  lang: string
  closed: boolean
  toggle: () => void
}) {
  const [lines, setLines] = useState<ThemedToken[][]>()
  const [visible, setVisible] = useState(false)
  const diagram = lang === 'transformer' && value.startsWith('输入序列')
  useEffect(() => {
    if (!visible || diagram || closed) return
    let active = true
    highlight(value, lang)
      .then((t) => {
        if (active) setLines(t)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [value, lang, visible, diagram, closed])
  return (
    <div
      className={diagram ? 'flowcode' : 'snippet'}
      ref={(el) => {
        if (el && !visible) {
          const obs = new IntersectionObserver((es) => {
            if (es[0].isIntersecting) {
              obs.disconnect()
              setVisible(true)
            }
          })
          obs.observe(el)
          return () => obs.disconnect()
        }
      }}
    >
      <div className="codebar row">
        <button className="fold" title="折叠代码" onClick={toggle}>
          <Arrow closed={closed} />
        </button>
        {!diagram || closed ? lang : ''}
        <span className="grow" />
        <Btn title="复制代码" icon={Copy} click={() => copy(value)} />
      </div>
      {!closed &&
        (diagram ? (
          <Diagram />
        ) : (
          <pre>
            <code>
              {lines
                ? lines.map((line, i) => (
                    <div key={i}>
                      {line.map((t, j) => (
                        <span style={{ color: t.color }} key={j}>
                          {t.content}
                        </span>
                      ))}
                      {'\n'}
                    </div>
                  ))
                : value}
            </code>
          </pre>
        ))}
    </div>
  )
}
