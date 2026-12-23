import { chromium } from 'playwright'
import { tmpdir } from 'node:os'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
const browser = await chromium.launch({
  channel:
    process.env.PW_CHANNEL ||
    (existsSync('/Applications/Google Chrome.app') ? 'chrome' : undefined),
  headless: true,
})
const errors = []
for (const [width, height] of [
  [1440, 900],
  [1280, 800],
  [1920, 1080],
]) {
  const p = await browser.newPage({ viewport: { width, height } })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  await p.goto('http://127.0.0.1:5173/')
  await p.locator('.diagram').first().waitFor({ timeout: 8000 })
  await p.waitForTimeout(500)
  const path = join(tmpdir(), 'vsp' + width + '.png')
  await p.screenshot({ path })
  console.log(path)
  if (width === 1440) {
    for (const [name, mode] of [
      ['light', '切换主题'],
      ['book', '阅读'],
    ]) {
      await p.getByTitle(mode, { exact: true }).click()
      await p.waitForTimeout(350)
      const path = join(tmpdir(), 'vsp' + name + '.png')
      await p.screenshot({ path })
      console.log(path)
    }
  }
  await p.close()
}
await browser.close()
if (errors.length) throw Error(errors.join('\n'))
