// @vitest-environment happy-dom
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HELP_RULES, navHelpText, placeBubble, resolveHelp } from '../composables/utils/helpMode'
import en from '../i18n/locales/en.json'
import fr from '../i18n/locales/fr.json'

function mount(html: string): HTMLElement {
  document.body.innerHTML = html
  return document.body
}
const $ = (selector: string) => document.querySelector(selector) as Element

describe('resolveHelp', () => {
  it('reads the data-help attribute of the control or of its ancestor', () => {
    mount('<button data-help="Reload the list."><i class="icon">refresh</i></button>')
    expect(resolveHelp($('.icon'))).toMatchObject({ text: 'Reload the list.', source: 'attribute' })
  })

  it('keeps the innermost explanation', () => {
    mount('<div data-help="Summary."><button data-help="Show all."><span class="label">All</span></button></div>')
    expect(resolveHelp($('.label'))?.text).toBe('Show all.')
    expect(resolveHelp($('div'))?.text).toBe('Summary.')
  })

  it('explains controls drawn by libraries with the rules, translated', () => {
    mount('<table><thead><tr><th class="sortable"><span class="name">Created</span></th></tr></thead></table>')
    const found = resolveHelp($('.name'), (key) => `[${key}]`)
    expect(found?.source).toBe('rule')
    expect(found?.text).toBe('[Sort the list by this column. Click again to reverse the order.]')
  })

  it('prefers a rule on a control inside an element that has its own help', () => {
    mount('<div data-help="The table."><div class="q-table__bottom"><button class="q-btn"><span class="arrow">›</span></button></div></div>')
    expect(resolveHelp($('.arrow'))?.text).toBe('Go to the previous or the next page of the list.')
  })

  it('gives the help of an expansion item to its header, not to its content', () => {
    mount(`
      <div class="q-expansion-item" data-help="Show the JSON.">
        <div class="q-expansion-item__container">
          <div class="q-item"><span class="header">Raw document</span></div>
          <div class="q-expansion-item__content"><pre class="json">{}</pre></div>
        </div>
      </div>`)
    expect(resolveHelp($('.header'))?.text).toBe('Show the JSON.')
    expect(resolveHelp($('.json'))).toBeNull()
  })

  it('falls back to the label of a control without help, and to nothing for plain text', () => {
    mount('<button aria-label="Close"><i>x</i></button><a href="/x" class="bare">x</a><p class="text">Hello</p>')
    expect(resolveHelp($('button i'))).toMatchObject({ text: 'Close', source: 'label' })
    expect(resolveHelp($('.bare'))).toMatchObject({ text: '', source: 'none' })
    expect(resolveHelp($('.text'))).toBeNull()
  })

  it('gives the help of the inner control of a Quasar field to the whole field', () => {
    mount(`
      <label class="q-field">
        <div class="q-field__label">Status</div>
        <div class="q-field__control"><input class="q-field__native" data-help="Show only these statuses."></div>
        <div class="q-field__append"><button class="q-btn" data-help="Preview the package.">Preview</button></div>
      </label>`)
    const onLabel = resolveHelp($('.q-field__label'))
    expect(onLabel?.text).toBe('Show only these statuses.')
    expect(onLabel?.element).toBe($('.q-field'))
    expect(resolveHelp($('input'))?.element).toBe($('.q-field'))
    expect(resolveHelp($('.q-btn'))?.text).toBe('Preview the package.')
  })

  it('ignores the help layer itself', () => {
    mount('<div data-help-ignore><button data-help="Leave.">x</button></div>')
    expect(resolveHelp($('button'))).toBeNull()
    expect(resolveHelp(null)).toBeNull()
  })
})

describe('placeBubble', () => {
  const viewport = { width: 1000, height: 800 }
  const bubble = { width: 200, height: 60 }
  const box = (top: number, left: number) => ({ top, left, bottom: top + 30, right: left + 100, width: 100, height: 30 })

  it('puts the bubble under the control, centred', () => {
    expect(placeBubble(box(100, 400), bubble, viewport)).toEqual({ top: 138, left: 350, placement: 'below' })
  })
  it('puts it above when there is no room below', () => {
    expect(placeBubble(box(750, 400), bubble, viewport)).toMatchObject({ top: 682, placement: 'above' })
  })
  it('keeps it inside the window', () => {
    expect(placeBubble(box(100, 0), bubble, viewport).left).toBe(8)
    expect(placeBubble(box(100, 950), bubble, viewport).left).toBe(792)
  })
})

describe('navHelpText', () => {
  it('explains each navigation tab from its path', () => {
    expect(navHelpText('/')).toMatch(/home page/)
    expect(navHelpText('/processes')).toMatch(/processes/)
    expect(navHelpText('/zoo/jobs/')).toMatch(/jobs/)
    expect(navHelpText('/swagger')).toMatch(/OpenAPI/)
    expect(navHelpText('/conformance')).toMatch(/conformance/)
    expect(navHelpText('/collections')).toBe('Open this page of the server.')
  })
})

describe('help texts are translated', () => {
  const root = join(__dirname, '..')
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return sources(path)
      return /\.(vue|ts)$/.test(name) ? [path] : []
    })
  const files = ['pages', 'components', 'layouts', 'composables'].flatMap((dir) => sources(join(root, dir)))

  // Every t('...') literal of a data-help binding.
  const helpKeys = new Set<string>()
  for (const file of files) {
    const text = readFileSync(file, 'utf-8')
    for (const binding of text.matchAll(/:data-help="([^"]*)"/g)) {
      for (const key of binding[1].matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) helpKeys.add(key[1].replace(/\\'/g, "'"))
    }
  }
  const ruleKeys = HELP_RULES.map((rule) => rule.text)
  const navKeys = ['/', '/swagger', '/conformance', '/processes', '/jobs', '/other'].map(navHelpText)

  it('finds the data-help bindings', () => {
    expect(helpKeys.size).toBeGreaterThan(100)
  })

  it('has every help text in English and in French', () => {
    const keys = [...helpKeys, ...ruleKeys, ...navKeys]
    expect(keys.filter((key) => !(key in en))).toEqual([])
    expect(keys.filter((key) => !(key in fr))).toEqual([])
  })

  it('has no untranslated data-help attribute', () => {
    const plain = files.flatMap((file) =>
      [...readFileSync(file, 'utf-8').matchAll(/\sdata-help="([^"]*)"/g)].map((m) => `${file}: ${m[1]}`)
    )
    expect(plain).toEqual([])
  })
})
