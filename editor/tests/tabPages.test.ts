import type { TabPageTools } from '../server/tabPages'
import type { TabsPageRequest } from '../shared/pageFiles'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { loadSfcParser } from '../server/childListEdits'
import { deletePage, planPageDeletion } from '../server/pageDeletion'
import { createPage } from '../server/pages'
import { readTabCandidates, removeTab, tabCandidateOf } from '../server/tabPages'
import { loadTypeScript } from '../server/vueBuild'
import { directoryError, standaloneDirectories } from '../shared/pageFiles'
import { isTabCandidatePath, tabComponentNames, tabImportPath, tabsError } from '../shared/tabPages'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const PAGES = 'vue-build/src/pages/'

let root: string
let tools: TabPageTools
let parsers: Pick<TabPageTools, 'ts' | 'sfc'>

async function put (file: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true })
  await writeFile(path.join(root, file), text)
}

const read = (file: string) => readFile(path.join(root, file), 'utf8')

const LIST = '<route lang="json5">\n{ meta: { title: \'訂單\' } }\n</route>\n\n<template>\n  <div />\n</template>\n'

beforeAll(async () => {
  const vueBuild = path.join(repoRoot, 'vue-build')
  const [ts, sfc] = await Promise.all([loadTypeScript(vueBuild), loadSfcParser(vueBuild)])
  parsers = { ts, sfc }
}, 30_000)

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'editor-tab-pages-'))
  tools = { ...parsers, root, format: async (_file, text) => text }
  await cp(path.join(repoRoot, 'vue-build/template/pages'), path.join(root, 'vue-build/template/pages'), { recursive: true })
  await put(`${PAGES}index.vue`, '<template><div /></template>\n')
  await put(`${PAGES}order/index.vue`, LIST)
  await put(`${PAGES}order/chart.vue`, '<route lang="json5">\n{ meta: { title: "訂單圖表" } }\n</route>\n\n<template><div /></template>\n')
  await put(`${PAGES}order/[id]/index.vue`, '<template><div /></template>\n')
  await put(`${PAGES}order/_ref/OrderList.vue`, '<script lang="ts" setup>\n  const { status } = defineProps<{ status?: string }>()\n</script>\n\n<template><div /></template>\n')
  await put(`${PAGES}customer/index.vue`, LIST.replace('訂單', '客戶'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('tab rules', () => {
  it('checks the tabs', () => {
    const order = `${PAGES}order/index.vue`
    const chart = `${PAGES}order/chart.vue`
    expect(tabsError([{ page: order, name: '訂單' }])).toContain('至少')
    expect(tabsError([{ page: order, name: '訂單' }, { page: null, name: '' }])).toContain('頁面')
    expect(tabsError([{ page: order, name: '訂單' }, { page: chart, name: ' ' }])).toContain('名稱')
    expect(tabsError([{ page: order, name: '訂單' }, { page: order, name: '圖表' }])).toContain('重複')
    expect(tabsError([{ page: order, name: '訂單' }, { page: chart, name: '訂單 ' }])).toContain('重複')
    expect(tabsError([{ page: order, name: '訂單' }, { page: chart, name: 'a\'b' }])).toContain('引號')
    expect(tabsError([{ page: order, name: '訂單' }, { page: chart, name: '圖表' }], [order])).toContain('不能作為頁籤')
    expect(tabsError([{ page: order, name: '訂單' }, { page: chart, name: '圖表' }])).toBeNull()
  })

  it('names the components after the paths', () => {
    expect(tabComponentNames([
      `${PAGES}customerOrder/index.vue`,
      `${PAGES}order/chart.vue`,
      `${PAGES}order/_ref/OrderList.vue`,
      `${PAGES}dashboard/_ref/OrderList.vue`,
      `${PAGES}tab/index.vue`,
    ], ['TabPage', 'TabPage2'])).toEqual(['CustomerOrderPage', 'OrderChart', 'OrderList', 'OrderList2', 'TabPage3'])
    expect(tabImportPath(`${PAGES}order/_ref/OrderList.vue`)).toBe('@/pages/order/_ref/OrderList.vue')
  })

  it('lists the paths that can be tabs', () => {
    expect(isTabCandidatePath(`${PAGES}order/index.vue`)).toBe(true)
    expect(isTabCandidatePath(`${PAGES}order/_ref/OrderList.vue`)).toBe(true)
    expect(isTabCandidatePath(`${PAGES}index.vue`)).toBe(false)
    expect(isTabCandidatePath(`${PAGES}order/[id]/index.vue`)).toBe(false)
    expect(isTabCandidatePath(`${PAGES}order/helper.ts`)).toBe(false)
  })

  it('checks the folders', () => {
    const paths = [`${PAGES}login.vue`, `${PAGES}order/index.vue`, `${PAGES}dashboard/index.vue`, `${PAGES}report/_ref/A.vue`]
    expect(standaloneDirectories(paths, ['order'])).toEqual(['dashboard', 'report'])
    expect(directoryError('', paths)).toContain('資料夾')
    expect(directoryError('Report', paths)).toContain('小寫')
    expect(directoryError('my-tabs', paths)).toContain('英文字母')
    expect(directoryError('login', paths)).toContain('login.vue')
    expect(directoryError('order', paths)).toBeNull()
    expect(directoryError('reports', paths)).toBeNull()
  })
})

describe('tab candidates', () => {
  it('reads the title or the file name', async () => {
    expect(await readTabCandidates(tools)).toEqual([
      { path: `${PAGES}customer/index.vue`, title: '客戶' },
      { path: `${PAGES}order/_ref/OrderList.vue`, title: 'OrderList' },
      { path: `${PAGES}order/chart.vue`, title: '訂單圖表' },
      { path: `${PAGES}order/index.vue`, title: '訂單' },
    ])
  })

  it.each([
    ['a TabPage', '<template>\n  <TabPage :tabs="[]" />\n</template>\n'],
    ['a required prop', '<script lang="ts" setup>\n  defineProps<{ id: string }>()\n</script>\n'],
    ['props of a named type', '<script lang="ts" setup>\n  defineProps<Props>()\n</script>\n'],
    ['runtime props', '<script lang="ts" setup>\n  defineProps({ id: String })\n</script>\n'],
    ['a required model', '<script lang="ts" setup>\n  const tab = defineModel<string>({ required: true })\n</script>\n'],
  ])('leaves out a page with %s', (_name, text) => {
    expect(tabCandidateOf(parsers.sfc, parsers.ts, `${PAGES}order/a.vue`, text)).toBeNull()
  })

  it('keeps a page with optional props and an optional model', () => {
    const text = '<script lang="ts" setup>\n  withDefaults(defineProps<{ a?: string }>(), { a: \'\' })\n  const tab = defineModel<string>(\'tab\', { default: \'\' })\n</script>\n'
    expect(tabCandidateOf(parsers.sfc, parsers.ts, `${PAGES}order/a.vue`, text)).toEqual({ path: `${PAGES}order/a.vue`, title: 'a' })
  })
})

describe('creating a tab page', () => {
  const request = (patch: Partial<TabsPageRequest> = {}): TabsPageRequest => ({
    kind: 'tabs',
    directory: 'report',
    name: 'index',
    title: '全部',
    reference: false,
    tabs: [{ page: `${PAGES}order/index.vue`, name: '訂單' }, { page: `${PAGES}customer/index.vue`, name: '客戶' }],
    ...patch,
  })

  it('copies the template with the tabs', async () => {
    const { created } = await createPage(tools, request())
    const text = await read(created[0]!)

    expect(created).toEqual([`${PAGES}report/index.vue`])
    expect(text).toBe([
      '<route lang="json5">',
      '{ meta: { title: \'全部\' } }',
      '</route>',
      '',
      '<script lang="ts" setup>',
      '  import TabPage from \'@/components/ui/panel/TabPage.vue\'',
      '  // 既有的頁面以元件 import，其 <route> 不生效',
      '  import OrderPage from \'@/pages/order/index.vue\'',
      '  import CustomerPage from \'@/pages/customer/index.vue\'',
      '</script>',
      '',
      '<template>',
      '  <TabPage :tabs="[\'訂單\', \'客戶\']">',
      '    <template #default="{ tab }">',
      '      <OrderPage v-if="tab === \'訂單\'" />',
      '      <CustomerPage v-if="tab === \'客戶\'" />',
      '    </template>',
      '  </TabPage>',
      '</template>',
      '',
    ].join('\n'))
    expect(text).not.toMatch(/__\w+__/)
  })

  it('writes a referenced tab page to _ref/ of the folder', async () => {
    const { created } = await createPage(tools, request({ directory: 'order', name: 'OrderTabs', reference: true, title: '' }))

    expect(created).toEqual([`${PAGES}order/_ref/OrderTabs.vue`])
    expect(await read(created[0]!)).not.toContain('<route lang')
  })

  it('escapes the tab names in the attributes', async () => {
    const { created } = await createPage(tools, request({ tabs: [{ page: `${PAGES}order/index.vue`, name: 'A&B' }, { page: `${PAGES}order/chart.vue`, name: '圖表' }] }))

    expect(await read(created[0]!)).toContain('<OrderPage v-if="tab === \'A&amp;B\'" />')
  })

  it.each<[string, Partial<TabsPageRequest>]>([
    ['a bad folder', { directory: 'My' }],
    ['an existing file', { directory: 'order', name: 'index' }],
    ['a missing title', { title: ' ' }],
    ['a page that cannot be a tab', { tabs: [{ page: `${PAGES}order/index.vue`, name: '訂單' }, { page: `${PAGES}order/[id]/index.vue`, name: '詳細' }] }],
  ])('rejects %s', async (_name, patch) => {
    await expect(createPage(tools, request(patch))).rejects.toThrow()
  })
})

describe('removing a tab', () => {
  const TABS = [
    '<script lang="ts" setup>',
    '  import TabPage from \'@/components/ui/panel/TabPage.vue\'',
    '  import CustomerPage from \'@/pages/customer/index.vue\'',
    '  import OrderPage from \'@/pages/order/index.vue\'',
    '</script>',
    '',
    '<template>',
    '  <TabPage :tabs="[\'訂單\', \'客戶\']">',
    '    <template #default="{ tab }">',
    '      <OrderPage v-if="tab === \'訂單\'" />',
    '      <CustomerPage v-if="tab === \'客戶\'" />',
    '    </template>',
    '  </TabPage>',
    '</template>',
    '',
  ].join('\n')

  it('removes the element, the name and the import', () => {
    const result = removeTab(parsers.sfc, parsers.ts, TABS, '@/pages/order/index.vue')

    expect(result).toEqual({ ok: true, titles: ['訂單'], text: TABS
      .replace('  import OrderPage from \'@/pages/order/index.vue\'\n', '')
      .replace('[\'訂單\', \'客戶\']', '[\'客戶\']')
      .replace('      <OrderPage v-if="tab === \'訂單\'" />\n', '') })
  })

  it('keeps a page that the next element continues with v-else', () => {
    const text = TABS.replace('<CustomerPage v-if="tab === \'客戶\'" />', '<CustomerPage v-else />')
    expect(removeTab(parsers.sfc, parsers.ts, text, '@/pages/order/index.vue')).toEqual({ ok: false })
  })

  it('keeps a page with another use', () => {
    const text = TABS.replace('  </TabPage>', '  </TabPage>\n  <OrderPage />')
    expect(removeTab(parsers.sfc, parsers.ts, text, '@/pages/order/index.vue')).toEqual({ ok: false })
  })

  it('removes the tab when the page is deleted', async () => {
    await put(`${PAGES}report/index.vue`, TABS)
    expect((await planPageDeletion(tools, `${PAGES}order/index.vue`)).removals).toEqual([{ file: `${PAGES}report/index.vue`, kind: 'tab', titles: ['訂單'] }])

    await deletePage(tools, `${PAGES}order/index.vue`)
    expect(await read(`${PAGES}report/index.vue`)).not.toContain('OrderPage')
  })
})
