import type { SfcParser } from '../server/childListEdits'
import type { TypeScript } from '../server/vueBuild'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadSfcParser } from '../server/childListEdits'
import { parseHomeRedirect, setHomeRedirect } from '../server/homeRedirect'
import { loadTypeScript } from '../server/vueBuild'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

let sfc: SfcParser
let ts: TypeScript

beforeAll(async () => {
  const vueBuild = path.join(repoRoot, 'vue-build')
  ;[ts, sfc] = await Promise.all([loadTypeScript(vueBuild), loadSfcParser(vueBuild)])
}, 30_000)

// <script setup> 的各行縮排兩格
function home (script: string[] | null): string {
  const block = script === null ? '' : `<script lang="ts" setup>\n${script.map(line => `  ${line}`).join('\n')}\n</script>\n\n`
  return `${block}<template>\n  <v-container />\n</template>\n`
}

const HELLO = '<route lang="json5">\n{ meta: { title: \'首頁\' } }\n</route>\n\n<script lang="ts" setup>\n  import HelloWorld from \'@/components/HelloWorld.vue\'\n</script>\n\n<template>\n  <HelloWorld />\n</template>\n'
const REDIRECT = home(['// 首頁沒有內容。redirect 須寫於 definePage()', 'definePage({ redirect: \'/dashboard\' })'])

const parse = (text: string) => parseHomeRedirect(sfc, ts, text).redirect
const set = (text: string, url: string | null) => setHomeRedirect(sfc, ts, text, url)

describe('reading the home redirect', () => {
  it('reads the url or no redirect', () => {
    expect(parse(REDIRECT)).toEqual({ kind: 'value', value: '/dashboard' })
    expect(parse(HELLO)).toEqual({ kind: 'value', value: null })
    expect(parse(home(null))).toEqual({ kind: 'value', value: null })
    expect(parse(home(['definePage({ meta: {} })']))).toEqual({ kind: 'value', value: null })
  })

  it('shows other code as it is', () => {
    expect(parse(home(['definePage({ redirect: to => \'/a\' })']))).toEqual({ kind: 'code', text: 'redirect: to => \'/a\'' })
    expect(parse(home(['definePage(options)']))).toEqual({ kind: 'code', text: 'definePage(options)' })
    expect(parse(home(['definePage({})', 'definePage({})']))?.kind).toBe('code')
    expect(() => set(home(['definePage(options)']), '/a')).toThrow('以程式碼寫成')
  })
})

describe('changing the home redirect', () => {
  it('replaces the url', () => {
    expect(set(REDIRECT, '/order')).toBe(REDIRECT.replace('/dashboard', '/order'))
  })

  it('adds definePage after the imports', () => {
    const text = set(HELLO, '/order')
    expect(text).toContain('  import HelloWorld from \'@/components/HelloWorld.vue\'\n\n  // redirect 須寫於 definePage()，寫於 <route> 時無效\n  definePage({ redirect: \'/order\' })\n</script>')
    expect(parse(text)).toEqual({ kind: 'value', value: '/order' })
  })

  it('adds definePage before the first statement', () => {
    expect(set(home(['const a = 1']), '/order')).toContain('<script lang="ts" setup>\n  // redirect 須寫於 definePage()，寫於 <route> 時無效\n  definePage({ redirect: \'/order\' })\n\n  const a = 1\n</script>')
  })

  it('adds a script setup before the template', () => {
    const text = set(home(null), '/order')
    expect(text).toBe(`<script lang="ts" setup>\n  // redirect 須寫於 definePage()，寫於 <route> 時無效\n  definePage({ redirect: '/order' })\n</script>\n\n${home(null)}`)
  })

  it('adds the redirect to the options of definePage', () => {
    expect(set(home(['definePage({ meta: {} })']), '/order')).toContain('definePage({ redirect: \'/order\', meta: {} })')
  })

  it('removes definePage, its comment and the empty script setup', () => {
    expect(set(REDIRECT, null)).toBe(home(null))
    expect(set(set(HELLO, '/order'), null)).toBe(HELLO)
  })

  it('keeps the other statements and options', () => {
    expect(set(home(['const a = 1', '', 'definePage({ redirect: \'/a\' })']), null)).toBe(home(['const a = 1']))
    expect(set(home(['definePage({ meta: {}, redirect: \'/a\' })']), null)).toContain('definePage({ meta: {} })')
    expect(set(home(['definePage({ redirect: \'/a\', meta: {} })']), null)).toContain('definePage({ meta: {} })')
  })

  it('does nothing without a change', () => {
    expect(set(HELLO, null)).toBe(HELLO)
    expect(set(home(null), null)).toBe(home(null))
  })
})
