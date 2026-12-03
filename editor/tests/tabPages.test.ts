import type { TabPageTools } from '../server/tabPages'
import type { TableSummary } from '../shared/api'
import type { TabsPageRequest, TabsSource } from '../shared/pageFiles'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { loadSfcParser } from '../server/childListEdits'
import { deletePage, planPageDeletion } from '../server/pageDeletion'
import { createPage } from '../server/pages'
import { listProjectFiles } from '../server/projectFiles'
import { readTabCandidates, removeTab, tabCandidateOf } from '../server/tabPages'
import { loadTypeScript } from '../server/vueBuild'
import { directoryError, standaloneDirectories } from '../shared/pageFiles'
import { columnTabsError, isTabCandidatePath, isTabListFor, isTabListName, tabColumnsOf, tabComponentNames, tabImportPath, tabsError } from '../shared/tabPages'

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
      { path: `${PAGES}customer/index.vue`, title: '客戶', table: null, props: [] },
      { path: `${PAGES}order/_ref/OrderList.vue`, title: 'OrderList', table: null, props: ['status'] },
      { path: `${PAGES}order/chart.vue`, title: '訂單圖表', table: null, props: [] },
      { path: `${PAGES}order/index.vue`, title: '訂單', table: null, props: [] },
    ])
  })

  it('reads the table of the only useListPage and the optional props', () => {
    const script = (code: string) => `<script lang="ts" setup>\n${code}\n</script>\n`
    const of = (code: string) => tabCandidateOf(parsers.sfc, parsers.ts, `${PAGES}order/_ref/A.vue`, script(code))

    expect(of('  const { status, match } = defineProps<{ status?: string, match?: object }>()\n  useListPage(\'order\', { match: () => ({ status }) })'))
      .toMatchObject({ table: 'order', props: ['status', 'match'] })
    expect(of('  useListPage(\'order\')\n  useListPage(\'customer\')')).toMatchObject({ table: null })
    expect(of('  useListPage(table)')).toMatchObject({ table: null })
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
    expect(tabCandidateOf(parsers.sfc, parsers.ts, `${PAGES}order/a.vue`, text)).toEqual({ path: `${PAGES}order/a.vue`, title: 'a', table: null, props: ['a'] })
  })
})

describe('creating a tab page', () => {
  const request = (patch: Partial<TabsPageRequest> = {}): TabsPageRequest => ({
    kind: 'tabs',
    directory: 'report',
    name: 'index',
    title: '全部',
    reference: false,
    source: { kind: 'pages', tabs: [{ page: `${PAGES}order/index.vue`, name: '訂單' }, { page: `${PAGES}customer/index.vue`, name: '客戶' }] },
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
    const { created } = await createPage(tools, request({ source: { kind: 'pages', tabs: [{ page: `${PAGES}order/index.vue`, name: 'A&B' }, { page: `${PAGES}order/chart.vue`, name: '圖表' }] } }))

    expect(await read(created[0]!)).toContain('<OrderPage v-if="tab === \'A&amp;B\'" />')
  })

  it.each<[string, Partial<TabsPageRequest>]>([
    ['a bad folder', { directory: 'My' }],
    ['an existing file', { directory: 'order', name: 'index' }],
    ['a missing title', { title: ' ' }],
    ['a page that cannot be a tab', { source: { kind: 'pages', tabs: [{ page: `${PAGES}order/index.vue`, name: '訂單' }, { page: `${PAGES}order/[id]/index.vue`, name: '詳細' }] } }],
  ])('rejects %s', async (_name, patch) => {
    await expect(createPage(tools, request(patch))).rejects.toThrow()
  })
})

describe('tabs by a column', () => {
  const SCHEMA = [
    'export const orderSchema: TableSchema<OrderRow> = {',
    '  tableLabel: \'訂單\',',
    '  labelColumn: \'title\',',
    '  columns: [',
    '    { key: \'title\', label: \'品名\', type: \'text\' },',
    '    { key: \'status\', label: \'狀態\', type: \'select\', options: [\'新\', \'舊\', \'完\'] },',
    '    { key: \'paid\', label: \'已付\', type: \'boolean\' },',
    '    { key: \'hasDate\', label: \'有日期\', type: \'boolean\' },',
    '    { key: \'rows\', label: \'列\', type: \'select\', options: [\'甲\', \'乙\'] },',
    '  ],',
    '  virtualColumns: [',
    '    { key: \'focus\', label: \'關注\', type: \'select\', options: [\'甲\', \'乙\'], value: () => null },',
    '  ],',
    '}',
    '',
  ].join('\n')
  const STATUS_LIST = `${PAGES}order/_ref/StatusList.vue`

  beforeEach(async () => {
    await put('vue-build/src/schema/tables/order.ts', SCHEMA)
    await put('vue-build/src/composables/actions/index.ts', 'export const tableActions = {\n  order: useOrderActions,\n}\n')
    await put('vue-build/src/composables/actions/useOrderActions.ts', 'export function useOrderActions () {\n  return { new: 1, bulkDelete: 1, edit, delete: 1 }\n}\n')
    await put(STATUS_LIST, '<script lang="ts" setup>\n  const { status } = defineProps<{ status?: string }>()\n  useListPage(\'order\', { match: () => ({ status }) })\n</script>\n\n<template><div /></template>\n')
  })

  const column = (key: string, type: string, options: string[] | null = null): TableSummary['columns'][number] => ({ key, label: null, type, virtual: false, header: null, refTable: null, options })
  const NEW_LIST = { directory: 'order', name: 'NewList', layout: 'list', view: { title: 'title' } } as const

  function request (source: Partial<Extract<TabsSource, { kind: 'column' }>> = {}, patch: Partial<TabsPageRequest> = {}): TabsPageRequest {
    return {
      kind: 'tabs',
      directory: 'order',
      name: 'tabs',
      title: '訂單',
      reference: false,
      source: { kind: 'column', table: 'order', column: 'status', tabs: null, list: { ...NEW_LIST }, ...source },
      ...patch,
    }
  }

  it('lists the select columns with options and the boolean columns', () => {
    const summary = { columns: [column('a', 'select', ['甲', '乙']), column('b', 'select', ['甲']), column('c', 'select'), column('d', 'boolean'), column('e', 'text')] } as TableSummary
    expect(tabColumnsOf(summary).map(item => item.key)).toEqual(['a', 'd'])
  })

  it('checks the column and the tabs', () => {
    const status = column('status', 'select', ['新', '舊', '完'])
    const paid = column('paid', 'boolean')
    expect(columnTabsError(undefined, null, true)).toContain('請選擇')
    expect(columnTabsError(column('title', 'text'), null, true)).toContain('不是')
    expect(columnTabsError(status, null, true)).toBeNull()
    expect(columnTabsError(status, ['新'], true)).toContain('至少')
    expect(columnTabsError(status, ['新', '無'], true)).toContain('不是 status 的選項')
    expect(columnTabsError(status, ['新', '新'], true)).toContain('重複')
    expect(columnTabsError(paid, ['已付', '已付'], true)).toContain('不可相同')
    expect(columnTabsError(paid, ['已付', ''], true)).toContain('是與否')
    expect(columnTabsError(paid, ['已付', '未\'付'], true)).toContain('引號')
    expect(columnTabsError(column('rows', 'boolean'), ['是', '否'], true)).toContain('新的列表中已有 rows')
    expect(columnTabsError(column('rows', 'boolean'), ['是', '否'], false)).toBeNull()
  })

  it('knows every name that the templates of the new list declare', async () => {
    for (const file of ['_ref/list.vue', '_ref/card-list.vue']) {
      const text = await readFile(path.join(repoRoot, 'vue-build/template/pages', file), 'utf8')
      const names = [...text.matchAll(/^ +(?:import(?: type)?|const) (\{[^}]*\}|\w+)/gm)].flatMap(([, declared]) => declared!.startsWith('{')
        ? declared!.slice(1, -1).split(',').map(item => item.split(':').at(-1)!.trim())
        : [declared!])
      expect(names.filter(name => name !== 'status' && !isTabListName(name))).toEqual([])
    }
    expect(isTabListName('default')).toBe(true)
    expect(isTabListName('status')).toBe(false)
  })

  it('finds the lists in _ref/ of the table with a prop of the column', () => {
    const list = { path: STATUS_LIST, title: 'StatusList', table: 'order', props: ['status'] }
    expect(isTabListFor(list, 'order', 'status')).toBe(true)
    expect(isTabListFor(list, 'order', 'paid')).toBe(false)
    expect(isTabListFor(list, 'customer', 'status')).toBe(false)
    expect(isTabListFor({ ...list, path: `${PAGES}order/status.vue` }, 'order', 'status')).toBe(false)
  })

  it('reads the options with optionsOf and adds a list', async () => {
    const { created } = await createPage(tools, request())
    const [page, list] = await Promise.all(created.map(file => read(file)))

    expect(created).toEqual([`${PAGES}order/tabs.vue`, `${PAGES}order/_ref/NewList.vue`])
    expect(page).toBe([
      '<route lang="json5">',
      '{ meta: { title: \'訂單\' } }',
      '</route>',
      '',
      '<script lang="ts" setup>',
      '  import TabPage from \'@/components/ui/panel/TabPage.vue\'',
      '  import NewList from \'@/pages/order/_ref/NewList.vue\'',
      '  import { optionsOf } from \'@/schema/options\'',
      '',
      '  // 頁籤直接取自 select 欄位的 options，不另外維護清單',
      '  const statusTabs = optionsOf(\'order\', \'status\')',
      '</script>',
      '',
      '<template>',
      '  <TabPage :tabs="statusTabs">',
      '    <template #default="{ tab }">',
      '      <NewList :status="tab" />',
      '    </template>',
      '  </TabPage>',
      '</template>',
      '',
    ].join('\n'))
    expect(list).toContain('  const { status, match: extraMatch } = defineProps<{\n    status?: string\n')
    expect(list).toContain('defineView(\'order\', {\n    title: \'title\',\n  })')
    expect(list).not.toMatch(/__\w+__/)
  })

  it('writes the custom options and the column for a virtual column', async () => {
    const { created } = await createPage(tools, request({ column: 'focus', tabs: ['乙', '甲'], list: { ...NEW_LIST, layout: 'card', view: { 'header.title': 'title' } } }))
    const [page, list] = await Promise.all(created.map(file => read(file)))

    expect(page).not.toContain('optionsOf')
    expect(page).toContain('  import NewList from \'@/pages/order/_ref/NewList.vue\'\n</script>')
    expect(page).toContain('<TabPage :tabs="[\'乙\', \'甲\']">')
    expect(page).toContain('<NewList :focus="tab" />')
    expect(list).toContain('    focus?: string\n')
    expect(list).toContain('match: () => ({ focus, ...extraMatch })')
    expect(list).toContain('item="card"')
  })

  it('compares with the name for yes on a boolean column', async () => {
    const { created } = await createPage(tools, request({ column: 'paid', tabs: [' 已付', '未付'] }))
    const [page, list] = await Promise.all(created.map(file => read(file)))

    expect(page).toContain('<TabPage :tabs="[\'已付\', \'未付\']">')
    expect(page).toContain('<NewList :paid="tab === \'已付\'" />')
    expect(list).toContain('const { paid = undefined, match: extraMatch }')
    expect(list).toContain('    paid?: boolean\n')
  })

  it('adjusts the new list to the actions of the table', async () => {
    await put('vue-build/src/composables/actions/useOrderActions.ts', 'export function useOrderActions () {\n  return { edit: 1 }\n}\n')
    const { created } = await createPage(tools, request({ list: { ...NEW_LIST, layout: 'card', view: { 'header.title': 'title' } } }))
    const list = await read(created[1]!)

    expect(list).toContain('  const { rows, loading, error } = useListPage(\'order\', {')
    expect(list).toContain('  const { edit } = useActions(\'order\')')
    expect(list).toContain('actions: row => [{ ...edit(row), display: \'text\' }, null, null, null],')
    expect(list).not.toMatch(/:fab|:app-bar|:selection/)
  })

  it('writes the prop in kebab-case in the template', async () => {
    const { created } = await createPage(tools, request({ column: 'hasDate', tabs: ['有', '沒有'] }))
    expect(await read(created[0]!)).toContain('<NewList :has-date="tab === \'有\'" />')
  })

  it('uses an existing list', async () => {
    const { created } = await createPage(tools, request({ list: STATUS_LIST }))

    expect(created).toEqual([`${PAGES}order/tabs.vue`])
    expect(await read(created[0]!)).toContain('  import StatusList from \'@/pages/order/_ref/StatusList.vue\'')
  })

  it.each<[string, TabsPageRequest]>([
    ['a missing table', request({ table: 'customer' })],
    ['a column that cannot make tabs', request({ column: 'title' })],
    ['a column with a name of the new list', request({ column: 'rows' })],
    ['a custom option that is not an option', request({ tabs: ['新', '無'] })],
    ['a list that cannot be a tab list', request({ list: `${PAGES}order/_ref/OrderList.vue` })],
    ['a new list in an existing file', request({ list: { ...NEW_LIST, name: 'StatusList' } })],
    ['a new list in the file of the tab page', request({ list: { ...NEW_LIST, name: 'OrderTabs' } }, { name: 'OrderTabs', reference: true, title: '' })],
  ])('rejects %s and writes nothing', async (_name, input) => {
    const before = await listProjectFiles(root)
    await expect(createPage(tools, input)).rejects.toThrow()
    expect(await listProjectFiles(root)).toEqual(before)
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
