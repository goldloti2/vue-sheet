import type { ChildListBlock, SfcParser } from '../server/childListEdits'
import type { TypeScript } from '../server/vueBuild'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { addChildList, loadSfcParser } from '../server/childListEdits'
import { loadTypeScript } from '../server/vueBuild'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

let sfc: SfcParser
let ts: TypeScript

beforeAll(async () => {
  const vueBuild = path.join(repoRoot, 'vue-build')
  ;[sfc, ts] = await Promise.all([loadSfcParser(vueBuild), loadTypeScript(vueBuild)])
}, 30_000)

const BLOCK: ChildListBlock = { table: 'order', name: 'line', title: '明細' }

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
  it('adds the block at the end of the #default template', () => {
    const text = textOf([
      '  <DetailPage :id="id" :row="row" table="order">',
      '    <template #default="{ row: order }">',
      '      <p>{{ order.id }}</p>',
      '    </template>',
      '  </DetailPage>',
      '',
    ].join('\n'))

    expect(text).toContain(`      <p>{{ order.id }}</p>\n\n${CHILD_LIST}\n    </template>\n  </DetailPage>`)
    expect(text).toContain(IMPORTS)
  })

  it.each(['v-slot:default', 'v-slot'])('finds the default slot written as %s', directive => {
    const text = textOf(`  <DetailPage :id="id" table="order">\n    <template ${directive}>\n    </template>\n  </DetailPage>\n`)

    expect(text).toContain(`    <template ${directive}>\n${CHILD_LIST}\n    </template>`)
  })

  it('adds the block before the end tag without a #default template', () => {
    const text = textOf([
      '  <DetailPage :id="id" table="order">',
      '    <template #top="{ row: order }">',
      '      <p>{{ order.id }}</p>',
      '    </template>',
      '  </DetailPage>',
      '',
    ].join('\n'))

    expect(text).toContain([
      '    </template>',
      '',
      '    <ChildList title="明細" :to="`/order/${id}/line`">',
      '      <LinePage />',
      '    </ChildList>',
      '  </DetailPage>',
    ].join('\n'))
  })

  it('changes a self-closing DetailPage to a pair of tags', () => {
    const text = textOf('  <DetailPage\n    :id="id"\n    table="order"\n  />\n')

    expect(text).toContain([
      '    table="order"',
      '  >',
      '    <ChildList title="明細" :to="`/order/${id}/line`">',
      '      <LinePage />',
      '    </ChildList>',
      '  </DetailPage>',
      '</template>',
    ].join('\n'))
  })

  it('takes the id expression from :id', () => {
    expect(textOf('  <DetailPage :id="route.params.id" table="order" />\n')).toContain(':to="`/order/${route.params.id}/line`"')
  })

  it('uses the name of an existing ChildList import', () => {
    const script = SCRIPT.replace('  import DetailPage', '  import Block from \'@/components/ui/page/ChildList.vue\'\n  import DetailPage')
    const text = textOf('  <DetailPage :id="id" table="order" />\n', script)

    expect(text).toContain('    <Block title="明細"')
    expect(text).toContain('    </Block>\n')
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
