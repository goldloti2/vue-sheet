import type { PageTools } from '../server/pages'
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { loadSfcParser } from '../server/childListEdits'
import { resolveImport } from '../server/imports'
import { deletePage, planPageDeletion } from '../server/pageDeletion'
import { loadTypeScript } from '../server/vueBuild'
import { isDeletablePage } from '../shared/pageFiles'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const PAGES = 'vue-build/src/pages/'

let root: string
let tools: PageTools
let parsers: Pick<PageTools, 'ts' | 'sfc'>

async function put (file: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true })
  await writeFile(path.join(root, file), text)
}

const read = (file: string) => readFile(path.join(root, file), 'utf8')
const exists = (file: string) => access(path.join(root, file)).then(() => true, () => false)

const DETAIL = [
  '<script lang="ts" setup>',
  '  import ChildList from \'@/components/ui/page/ChildList.vue\'',
  '  import DetailPage from \'@/components/ui/page/DetailPage.vue\'',
  '  import LinePage from \'./line.vue\'',
  '</script>',
  '',
  '<template>',
  '  <DetailPage :id="id" table="order">',
  '    <ChildList title="明細" :to="`/order/${id}/line`">',
  '      <LinePage />',
  '    </ChildList>',
  '  </DetailPage>',
  '</template>',
  '',
].join('\n')

const DETAIL_WITHOUT_LINE = [
  '<script lang="ts" setup>',
  '  import DetailPage from \'@/components/ui/page/DetailPage.vue\'',
  '</script>',
  '',
  '<template>',
  '  <DetailPage :id="id" table="order">',
  '  </DetailPage>',
  '</template>',
  '',
].join('\n')

const NAVIGATION = [
  'import { mdiAccount, mdiCart } from \'@mdi/js\'',
  'export const navItems = [',
  '  { title: \'訂單\', icon: mdiCart, to: \'/order\' },',
  '  { title: \'客戶\', icon: mdiAccount, to: \'/customer\' },',
  ']',
  '',
].join('\n')

beforeAll(async () => {
  const vueBuild = path.join(repoRoot, 'vue-build')
  const [ts, sfc] = await Promise.all([loadTypeScript(vueBuild), loadSfcParser(vueBuild)])
  parsers = { ts, sfc }
}, 30_000)

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'editor-page-deletion-'))
  tools = { ...parsers, root, format: async (_file, text) => text }
  await put(`${PAGES}order/index.vue`, '<template><div /></template>\n')
  await put(`${PAGES}order/[id]/index.vue`, DETAIL)
  await put(`${PAGES}order/[id]/line.vue`, '<template><div /></template>\n')
  await put(`${PAGES}customer/index.vue`, '<template><div /></template>\n')
  await put('vue-build/src/config/navigation.ts', NAVIGATION)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('isDeletablePage', () => {
  it.each([
    [`${PAGES}order/index.vue`, true],
    [`${PAGES}order/[id]/line.vue`, true],
    [`${PAGES}order/_ref/OrderList.vue`, true],
    [`${PAGES}index.vue`, false],
    [`${PAGES}login.vue`, false],
    [`${PAGES}order/helper.ts`, false],
    ['vue-build/src/components/A.vue', false],
  ])('%s → %s', (file, expected) => {
    expect(isDeletablePage(file)).toBe(expected)
  })
})

describe('resolveImport', () => {
  it.each([
    [`${PAGES}order/[id]/index.vue`, './line.vue', `${PAGES}order/[id]/line.vue`],
    [`${PAGES}report/index.vue`, '../order/index.vue', `${PAGES}order/index.vue`],
    ['vue-build/src/composables/actions/useOrderActions.ts', '@/pages/order/index.vue', `${PAGES}order/index.vue`],
    [`${PAGES}order/index.vue`, 'vue', null],
  ])('%s imports %s', (from, specifier, expected) => {
    expect(resolveImport(from, specifier)).toBe(expected)
  })
})

describe('deletePage', () => {
  it('deletes an expanded page and removes its block from the detail page', async () => {
    const plan = await planPageDeletion(tools, `${PAGES}order/[id]/line.vue`)

    expect(plan).toEqual({ path: `${PAGES}order/[id]/line.vue`, removals: [{ file: `${PAGES}order/[id]/index.vue`, kind: 'child', titles: ['明細'] }], importers: [] })

    const result = await deletePage(tools, `${PAGES}order/[id]/line.vue`)

    expect(result).toEqual({ deleted: `${PAGES}order/[id]/line.vue`, edited: [`${PAGES}order/[id]/index.vue`] })
    expect(await exists(`${PAGES}order/[id]/line.vue`)).toBe(false)
    expect(await read(`${PAGES}order/[id]/index.vue`)).toBe(DETAIL_WITHOUT_LINE)
  })

  it('removes the navigation items that link to the page and the empty folder', async () => {
    const result = await deletePage(tools, `${PAGES}customer/index.vue`)

    expect(result.edited).toEqual(['vue-build/src/config/navigation.ts'])
    expect(await read('vue-build/src/config/navigation.ts')).toBe([
      'import { mdiCart } from \'@mdi/js\'',
      'export const navItems = [',
      '  { title: \'訂單\', icon: mdiCart, to: \'/order\' },',
      ']',
      '',
    ].join('\n'))
    expect(await readdir(path.join(root, PAGES))).toEqual(['order'])
  })

  it('lists the other importers and leaves them unchanged', async () => {
    const report = '<script lang="ts" setup>\n  import OrderList from \'../order/index.vue\'\n</script>\n\n<template>\n  <OrderList />\n</template>\n'
    const dashboard = '<script lang="ts" setup>\n  import { defineAsyncComponent } from \'vue\'\n\n  const OrderList = defineAsyncComponent(() => import(\'@/pages/order/index.vue\'))\n</script>\n'
    const actions = 'export { default } from \'@/pages/order/index.vue\'\n'
    await put(`${PAGES}report/index.vue`, report)
    await put(`${PAGES}dashboard/index.vue`, dashboard)
    await put('vue-build/src/composables/actions/useOrderActions.ts', actions)
    await put(`${PAGES}other/index.vue`, '<script lang="ts" setup>\n  import OrderList from \'../orders/index.vue\'\n</script>\n')

    const plan = await planPageDeletion(tools, `${PAGES}order/index.vue`)

    expect(plan.removals).toEqual([])
    expect(plan.importers.toSorted()).toEqual(['vue-build/src/composables/actions/useOrderActions.ts', `${PAGES}dashboard/index.vue`, `${PAGES}report/index.vue`])

    await deletePage(tools, `${PAGES}order/index.vue`)

    expect(await read(`${PAGES}report/index.vue`)).toBe(report)
    expect(await read(`${PAGES}dashboard/index.vue`)).toBe(dashboard)
    expect(await read('vue-build/src/composables/actions/useOrderActions.ts')).toBe(actions)
    expect(await read('vue-build/src/config/navigation.ts')).not.toContain('/order\'')
  })

  it('lists a detail page whose block cannot be removed as an importer', async () => {
    const detail = DETAIL.replace('  </DetailPage>', '    <LinePage />\n  </DetailPage>')
    await put(`${PAGES}order/[id]/index.vue`, detail)

    const plan = await planPageDeletion(tools, `${PAGES}order/[id]/line.vue`)

    expect(plan.removals).toEqual([])
    expect(plan.importers).toEqual([`${PAGES}order/[id]/index.vue`])

    await deletePage(tools, `${PAGES}order/[id]/line.vue`)

    expect(await read(`${PAGES}order/[id]/index.vue`)).toBe(detail)
  })

  it('keeps the expanded pages when the detail page is deleted', async () => {
    await deletePage(tools, `${PAGES}order/[id]/index.vue`)

    expect(await readdir(path.join(root, PAGES, 'order/[id]'))).toEqual(['line.vue'])
  })

  it.each([
    [`${PAGES}index.vue`, '不能刪除'],
    [`${PAGES}login.vue`, '不能刪除'],
    ['vue-build/src/config/navigation.ts', '不能刪除'],
    [`${PAGES}missing/index.vue`, '找不到'],
  ])('refuses %s and writes nothing', async (file, message) => {
    await put(`${PAGES}index.vue`, '<template><div /></template>\n')
    await put(`${PAGES}login.vue`, '<template><div /></template>\n')

    await expect(deletePage(tools, file)).rejects.toThrow(message)
    expect(await exists(file === `${PAGES}missing/index.vue` ? `${PAGES}order/index.vue` : file)).toBe(true)
    expect(await read('vue-build/src/config/navigation.ts')).toBe(NAVIGATION)
  })
})
