import type { ChildListBlock, SfcParser } from '../server/childListEdits'
import type { TypeScript } from '../server/vueBuild'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { addChildList, loadSfcParser, removeChildList } from '../server/childListEdits'
import { loadTypeScript } from '../server/vueBuild'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

let sfc: SfcParser
let ts: TypeScript

beforeAll(async () => {
  const vueBuild = path.join(repoRoot, 'vue-build')
  ;[sfc, ts] = await Promise.all([loadSfcParser(vueBuild), loadTypeScript(vueBuild)])
}, 30_000)

const BLOCK: ChildListBlock = { table: 'order', name: 'line', title: '明細', slot: '$line_order' }

const SCRIPT = `<script lang="ts" setup>
  import DetailPage from '@/components/ui/page/DetailPage.vue'
  import { useRecordPage } from '@/composables/page/useRecordPage'

  const { id, row, loading, error } = useRecordPage('order')
</script>
`

const IMPORTS = `  import { useRecordPage } from '@/composables/page/useRecordPage'
  import ChildList from '@/components/ui/page/ChildList.vue'
  import LinePage from './line.vue'
`

const CHILD_LIST = `      <ChildList title="明細" :to="\`/order/\${id}/line\`">
        <LinePage />
      </ChildList>`

const SLOT = `    <template #$line_order="{ row: parent }">
${CHILD_LIST.replace('${id}', '${parent.id}')}
    </template>`

function edit (template: string, script = SCRIPT, block = BLOCK) {
  return addChildList(sfc, ts, `${script}\n<template>\n${template}</template>\n`, block)
}

function textOf (template: string, script = SCRIPT): string {
  const result = edit(template, script)
  if (!result.ok) {
    throw new Error(result.reason)
  }
  return result.text
}

describe('addChildList', () => {
  it('adds a template of the named slot at the end of DetailPage', () => {
    const text = textOf([
      '  <DetailPage :id="id" :row="row" table="order">',
      '    <template #default="{ row: order }">',
      '      <p>{{ order.id }}</p>',
      '    </template>',
      '  </DetailPage>',
      '',
    ].join('\n'))

    expect(text).toContain(`      <p>{{ order.id }}</p>\n    </template>\n\n${SLOT}\n  </DetailPage>`)
    expect(text).toContain(IMPORTS)
  })

  it('adds the template after the content of the default slot without a template', () => {
    const text = textOf('  <DetailPage :id="id" table="order">\n    <p>{{ id }}</p>\n  </DetailPage>\n')

    expect(text).toContain(`    <p>{{ id }}</p>\n\n${SLOT}\n  </DetailPage>`)
  })

  it.each(['#$line_order', 'v-slot:$line_order', '#$line_order="{ row: order }"'])('adds the block at the end of the slot written as %s', directive => {
    const text = textOf([
      '  <DetailPage :id="id" table="order">',
      `    <template ${directive}>`,
      '      <p>{{ id }}</p>',
      '    </template>',
      '  </DetailPage>',
      '',
    ].join('\n'))

    expect(text).toContain(`    <template ${directive}>\n      <p>{{ id }}</p>\n\n${CHILD_LIST}\n    </template>\n  </DetailPage>`)
    expect(text.match(/<template/g)).toHaveLength(2)
  })

  it('does not use the slot of another relation', () => {
    const text = textOf('  <DetailPage :id="id" table="order">\n    <template #$note_order>\n    </template>\n  </DetailPage>\n')

    expect(text).toContain(`    <template #$note_order>\n    </template>\n\n${SLOT}\n  </DetailPage>`)
  })

  it('changes a self-closing DetailPage to a pair of tags', () => {
    const text = textOf('  <DetailPage\n    :id="id"\n    table="order"\n  />\n')

    expect(text).toContain([
      '    table="order"',
      '  >',
      SLOT,
      '  </DetailPage>',
      '</template>',
    ].join('\n'))
  })

  it('takes the id expression from :id in an existing slot', () => {
    const text = textOf('  <DetailPage :id="route.params.id" table="order">\n    <template #$line_order>\n    </template>\n  </DetailPage>\n')

    expect(text).toContain(':to="`/order/${route.params.id}/line`"')
  })

  it('uses :id without a slot parameter when parent is taken', () => {
    const text = edit('  <DetailPage :id="id" table="order" />\n', SCRIPT.replace('</script>', '  const parent = 1\n</script>'))

    expect(text.ok && text.text).toContain(`    <template #$line_order>\n${CHILD_LIST}\n    </template>`)
  })

  it('uses the name of an existing ChildList import', () => {
    const script = SCRIPT.replace('  import DetailPage', '  import Block from \'@/components/ui/page/ChildList.vue\'\n  import DetailPage')
    const text = textOf('  <DetailPage :id="id" table="order" />\n', script)

    expect(text).toContain('      <Block title="明細"')
    expect(text).toContain('      </Block>\n')
    expect(text.match(/ChildList\.vue/g)).toHaveLength(1)
    expect(text).toContain('  import LinePage from \'./line.vue\'\n')
  })

  it('escapes the title', () => {
    expect(textOf('  <DetailPage :id="id" table="order" />\n')).toContain('title="明細"')
    const result = addChildList(sfc, ts, `${SCRIPT}\n<template>\n  <DetailPage :id="id" table="order" />\n</template>\n`, { ...BLOCK, title: 'A&"B' })

    expect(result.ok && result.text).toContain('title="A&amp;&quot;B"')
  })

  it.each([
    ['no DetailPage', '  <div />\n', '沒有 DetailPage'],
    ['two DetailPages', '  <div>\n    <DetailPage :id="id" table="order" />\n    <DetailPage :id="id" table="order" />\n  </div>\n', '2 個 DetailPage'],
    ['no :id', '  <DetailPage id="a" table="order" />\n', ':id'],
  ])('refuses %s', (_name, template, reason) => {
    const result = edit(template)

    expect(result.ok).toBe(false)
    expect(!result.ok && result.reason).toContain(reason)
  })

  it.each([
    ['the page name', '  const LinePage = 1\n', 'LinePage'],
    ['ChildList', '  import ChildList from \'./other.vue\'\n', 'ChildList'],
  ])('refuses when %s is taken', (_name, line, reason) => {
    const result = edit('  <DetailPage :id="id" table="order" />\n', SCRIPT.replace('</script>', `${line}</script>`))

    expect(result.ok).toBe(false)
    expect(!result.ok && result.reason).toContain(reason)
  })

  it('refuses a file without <script setup>', () => {
    const result = addChildList(sfc, ts, '<template>\n  <DetailPage :id="id" table="order" />\n</template>\n', BLOCK)

    expect(!result.ok && result.reason).toContain('<script setup>')
  })
})

describe('removeChildList', () => {
  const page = (imports: string, template: string) => [
    '<script lang="ts" setup>',
    '  import ChildList from \'@/components/ui/page/ChildList.vue\'',
    '  import DetailPage from \'@/components/ui/page/DetailPage.vue\'',
    imports,
    '</script>',
    '',
    '<template>',
    '  <DetailPage :id="id" table="order">',
    template,
    '  </DetailPage>',
    '</template>',
    '',
  ].join('\n')

  const LINE = '    <ChildList title="明細" :to="`/order/${id}/line`">\n      <LinePage />\n    </ChildList>'
  const NOTE = '    <ChildList hide-empty :title="noteTitle">\n      <NotePage />\n    </ChildList>'

  it('removes the only block, its import, the ChildList import and the blank line before it', () => {
    const text = page('  import LinePage from \'./line.vue\'', `    <p>本文</p>\n\n${LINE}`)
    const result = removeChildList(sfc, ts, text, './line.vue')

    expect(result).toEqual({
      ok: true,
      titles: ['明細'],
      text: [
        '<script lang="ts" setup>',
        '  import DetailPage from \'@/components/ui/page/DetailPage.vue\'',
        '</script>',
        '',
        '<template>',
        '  <DetailPage :id="id" table="order">',
        '    <p>本文</p>',
        '  </DetailPage>',
        '</template>',
        '',
      ].join('\n'),
    })
  })

  it('keeps the ChildList import while other blocks remain', () => {
    const text = page('  import LinePage from \'./line.vue\'\n  import NotePage from \'./note.vue\'', `${LINE}\n\n${NOTE}`)
    const result = removeChildList(sfc, ts, text, './note.vue')

    expect(result.ok && result.titles).toEqual(['noteTitle'])
    expect(result.ok && result.text).toBe(page('  import LinePage from \'./line.vue\'', LINE))
  })

  it('removes the blank line after a first block', () => {
    const text = page('  import LinePage from \'./line.vue\'\n  import NotePage from \'./note.vue\'', `${LINE}\n\n${NOTE}`)
    const result = removeChildList(sfc, ts, text, './line.vue')

    expect(result.ok && result.text).toBe(page('  import NotePage from \'./note.vue\'', NOTE))
  })

  it('removes a slot template that only holds the block', () => {
    const text = page('  import LinePage from \'./line.vue\'', `    <template #default="{ row: order }">\n  ${LINE.replaceAll('\n', '\n  ')}\n    </template>`)
    const result = removeChildList(sfc, ts, text, './line.vue')

    expect(result.ok && result.text).toBe([
      '<script lang="ts" setup>',
      '  import DetailPage from \'@/components/ui/page/DetailPage.vue\'',
      '</script>',
      '',
      '<template>',
      '  <DetailPage :id="id" table="order">',
      '  </DetailPage>',
      '</template>',
      '',
    ].join('\n'))
  })

  it('removes the named slot added by addChildList', () => {
    const original = `${SCRIPT}\n<template>\n  <DetailPage :id="id" table="order">\n    <p>{{ id }}</p>\n  </DetailPage>\n</template>\n`
    const added = addChildList(sfc, ts, original, BLOCK)
    const result = added.ok ? removeChildList(sfc, ts, added.text, './line.vue') : added

    expect(result.ok && result.text).toBe(original)
  })

  it.each([
    ['used outside a ChildList', `${LINE}\n    <LinePage />`],
    ['not the only child of the ChildList', '    <ChildList title="明細">\n      <LinePage />\n      <p />\n    </ChildList>'],
    ['used in an expression', `${LINE}\n    <component :is="LinePage" />`],
  ])('refuses a page %s', (_name, template) => {
    expect(removeChildList(sfc, ts, page('  import LinePage from \'./line.vue\'', template), './line.vue')).toEqual({ ok: false })
  })

  it('refuses a page used in the script', () => {
    const text = page('  import LinePage from \'./line.vue\'\n  const pages = [LinePage]', LINE)

    expect(removeChildList(sfc, ts, text, './line.vue')).toEqual({ ok: false })
  })
})
