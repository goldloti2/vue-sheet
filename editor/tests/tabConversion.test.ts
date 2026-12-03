import type { TabPageTools } from '../server/tabPages'
import type { CopiedListRequest, TabsPageRequest } from '../shared/pageFiles'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { loadSfcParser } from '../server/childListEdits'
import { retargetImports } from '../server/imports'
import { createPage } from '../server/pages'
import { listProjectFiles } from '../server/projectFiles'
import { copiedListText, parseOrigin, readTabOrigin } from '../server/tabConversion'
import { loadTypeScript } from '../server/vueBuild'
import { isTabOriginPath } from '../shared/pageFiles'
import { originNameError } from '../shared/tabPages'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const PAGES = 'vue-build/src/pages/'
const ORIGIN = `${PAGES}order/index.vue`

let root: string
let tools: TabPageTools
let parsers: Pick<TabPageTools, 'ts' | 'sfc'>

async function put (file: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true })
  await writeFile(path.join(root, file), text)
}

const read = (file: string) => readFile(path.join(root, file), 'utf8')

const SCHEMA = [
  'export const orderSchema: TableSchema<OrderRow> = {',
  '  tableLabel: \'訂單\',',
  '  labelColumn: \'title\',',
  '  columns: [',
  '    { key: \'title\', label: \'品名\', type: \'text\' },',
  '    { key: \'status\', label: \'狀態\', type: \'select\', options: [\'新\', \'舊\', \'完\'] },',
  '    { key: \'paid\', label: \'已付\', type: \'boolean\' },',
  '    { key: \'rows\', label: \'列\', type: \'select\', options: [\'甲\', \'乙\'] },',
  '  ],',
  '}',
  '',
].join('\n')

// 一行一個字串，<script setup> 的內容縮排兩格
function page (script: string[], template = '  <ListPage item="profile" :rows="rows" table="order" />'): string {
  return [
    '<route lang="json5">',
    '{ meta: { title: \'訂單\' } }',
    '</route>',
    '',
    '<script lang="ts" setup>',
    ...script.map(line => line === '' ? '' : `  ${line}`),
    '</script>',
    '',
    '<template>',
    template,
    '</template>',
    '',
  ].join('\n')
}

const ORIGIN_TEXT = page([
  'import ListPage from \'@/components/ui/page/ListPage.vue\'',
  'import { useListPage } from \'@/composables/page/useListPage\'',
  'import Extra from \'./_ref/Extra.vue\'',
  '',
  'const { rows, loading } = useListPage(\'order\', {',
  '  // 分組',
  '  levels: [],',
  '})',
])

beforeAll(async () => {
  const vueBuild = path.join(repoRoot, 'vue-build')
  const [ts, sfc] = await Promise.all([loadTypeScript(vueBuild), loadSfcParser(vueBuild)])
  parsers = { ts, sfc }
}, 30_000)

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'editor-tab-conversion-'))
  tools = { ...parsers, root, format: async (_file, text) => text }
  await cp(path.join(repoRoot, 'vue-build/template/pages'), path.join(root, 'vue-build/template/pages'), { recursive: true })
  await put('vue-build/src/schema/tables/order.ts', SCHEMA)
  await put(ORIGIN, ORIGIN_TEXT)
  await put(`${PAGES}order/_ref/Extra.vue`, '<template><div /></template>\n')
  await put(`${PAGES}report/index.vue`, '<script lang="ts" setup>\n  import OrderPage from \'../order/index.vue\'\n</script>\n\n<template><OrderPage /></template>\n')
  await put(`${PAGES}dashboard/index.vue`, '<script lang="ts" setup>\n  import OrderPage from \'@/pages/order/index.vue\'\n</script>\n\n<template><OrderPage /></template>\n')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('origin', () => {
  it('accepts routed pages only', () => {
    expect(isTabOriginPath(ORIGIN)).toBe(true)
    expect(isTabOriginPath(`${PAGES}order/tabs.vue`)).toBe(true)
    expect(isTabOriginPath(`${PAGES}index.vue`)).toBe(false)
    expect(isTabOriginPath(`${PAGES}order/_ref/OrderList.vue`)).toBe(false)
    expect(isTabOriginPath(`${PAGES}order/[id]/index.vue`)).toBe(false)
    expect(isTabOriginPath(`${PAGES}[id].vue`)).toBe(false)
  })

  it('reads the table, the names and the importers', async () => {
    const origin = await readTabOrigin(tools, ORIGIN)
    expect(origin).toMatchObject({ path: ORIGIN, table: 'order', directory: 'order', name: 'index', title: '訂單', layout: 'profile' })
    expect(origin.names).toEqual(expect.arrayContaining(['ListPage', 'useListPage', 'Extra', 'rows', 'loading']))
    expect(origin.importers.toSorted()).toEqual([`${PAGES}dashboard/index.vue`, `${PAGES}report/index.vue`])
  })

  it('reads the keys of match and the props', () => {
    const parsed = parseOrigin(parsers.sfc, parsers.ts, page([
      'const { kind, size = 1 } = defineProps<{ kind?: string, size?: number }>()',
      'useListPage(\'order\', { match: () => ({ owner: \'me\', ...extra, kind }) })',
    ], '  <ListPage item="tile" />'))
    expect(parsed.ok && parsed.names).toEqual(expect.arrayContaining(['kind', 'size', 'owner']))
    expect(parsed.ok && parsed.layout).toBeNull()
  })

  it.each([
    ['沒有 <script setup>', '<template><div /></template>\n'],
    ['只有一個 useListPage', page(['useListPage(\'order\')', 'useListPage(\'order\')'])],
    ['只有一個 useListPage', page(['const rows = 1'])],
    ['第一個參數', page(['useListPage(table)'])],
    ['第二個參數須為物件', page(['useListPage(\'order\', options)'])],
    ['match 須寫成', page(['useListPage(\'order\', { match: () => { return {} } })'])],
    ['match 須寫成', page(['useListPage(\'order\', { match })'])],
    ['計算的 key', page(['useListPage(\'order\', { match: () => ({ [key]: 1 }) })'])],
    ['defineProps 須寫成', page(['const props = defineProps<{ kind?: string }>()', 'useListPage(\'order\')'])],
    ['defineProps 須寫成', page(['const { kind } = withDefaults(defineProps<{ kind?: string }>(), {})', 'useListPage(\'order\')'])],
    ['defineProps 須寫成', page(['const { kind, ...others } = defineProps<{ kind?: string }>()', 'useListPage(\'order\')'])],
    ['defineProps 須寫成', page(['const { kind } = defineProps<Props>()', 'useListPage(\'order\')'])],
  ])('rejects a page: %s', (reason, text) => {
    const parsed = parseOrigin(parsers.sfc, parsers.ts, text)
    expect(parsed.ok ? null : parsed.reason).toContain(reason)
  })

  it('rejects other paths and unknown tables', async () => {
    await put(`${PAGES}order/_ref/OrderList.vue`, ORIGIN_TEXT)
    await put(`${PAGES}order/other.vue`, ORIGIN_TEXT.replace('\'order\', {', '\'unknown\', {'))
    await expect(readTabOrigin(tools, `${PAGES}order/_ref/OrderList.vue`)).rejects.toThrow('不能為')
    await expect(readTabOrigin(tools, `${PAGES}order/missing.vue`)).rejects.toThrow('找不到')
    await expect(readTabOrigin(tools, `${PAGES}order/other.vue`)).rejects.toThrow('找不到表 unknown')
  })

  it('rejects the names of the page and the reserved words', () => {
    expect(originNameError('rows', ['rows'])).toContain('原頁已有 rows')
    expect(originNameError('key', [])).toContain('key')
    expect(originNameError('status', ['rows'])).toBeNull()
  })
})

describe('copied list', () => {
  const STATUS = { key: 'status', type: 'select' }
  const PAID = { key: 'paid', type: 'boolean' }
  const copy = (text: string, column = STATUS) => copiedListText(parsers.sfc, parsers.ts, ORIGIN, text, column)

  it('removes the route and changes the relative imports', () => {
    const text = copy(ORIGIN_TEXT)
    expect(text.startsWith('<script lang="ts" setup>')).toBe(true)
    expect(text).toContain('import Extra from \'@/pages/order/_ref/Extra.vue\'')
  })

  it('adds the prop after the imports and the match before the other options', () => {
    const text = copy(ORIGIN_TEXT)
    expect(text).toContain([
      '  import Extra from \'@/pages/order/_ref/Extra.vue\'',
      '',
      '  // status：由頁籤頁傳入，只列出此值的列。沒有傳入時列出全部',
      '  const { status } = defineProps<{',
      '    status?: string',
      '  }>()',
      '',
      '  const { rows, loading } = useListPage(\'order\', {',
      '    match: () => ({ status }),',
      '    // 分組',
    ].join('\n'))
  })

  it('adds the options when useListPage has one argument', () => {
    const text = copy(page(['const { rows } = useListPage(\'order\')']), PAID)
    expect(text).toContain('  // paid：')
    expect(text).toContain('  const { paid = undefined } = defineProps<{\n    paid?: boolean\n  }>()\n\n  const { rows } = useListPage(\'order\', { match: () => ({ paid }) })')
  })

  it('adds the column to match and to the props', () => {
    const text = copy(page([
      'const { kind } = defineProps<{ kind?: string }>()',
      'useListPage(\'order\', { match: () => ({ kind }) })',
    ]), PAID)
    expect(text).toContain('const { kind, paid = undefined } = defineProps<{ kind?: string, paid?: boolean }>()')
    expect(text).toContain('useListPage(\'order\', { match: () => ({ paid, kind }) })')
  })

  it('adds a line to the multiline props and match', () => {
    const text = copy(page([
      'const { kind } = defineProps<{',
      '  kind?: string',
      '}>()',
      'useListPage(\'order\', {',
      '  match: () => ({',
      '    kind,',
      '  }),',
      '})',
    ]))
    expect(text).toContain('  const { kind, status } = defineProps<{\n    kind?: string\n    status?: string\n  }>()')
    expect(text).toContain('  match: () => ({\n      status,\n      kind,\n    }),')
  })

  it('fills the empty objects', () => {
    const text = copy(page(['const { } = defineProps<{}>()', 'useListPage(\'order\', {})']))
    expect(text).toContain('const { status } = defineProps<{ status?: string }>()')
    expect(text).toContain('useListPage(\'order\', { match: () => ({ status }) })')
  })

  it('retargets the imports of a file', () => {
    const report = '<script lang="ts" setup>\n  import OrderPage from \'../order/index.vue\'\n  import Other from \'../order/other.vue\'\n</script>\n'
    expect(retargetImports(parsers, `${PAGES}report/index.vue`, report, ORIGIN, `${PAGES}order/_ref/OrderList.vue`))
      .toBe('<script lang="ts" setup>\n  import OrderPage from \'@/pages/order/_ref/OrderList.vue\'\n  import Other from \'../order/other.vue\'\n</script>\n')
  })
})

describe('tab page from a list page', () => {
  const LIST = `${PAGES}order/_ref/OrderList.vue`

  function request (name: string, list: Partial<CopiedListRequest> = {}, column = 'status'): TabsPageRequest {
    return {
      kind: 'tabs',
      directory: 'order',
      name,
      title: '訂單',
      reference: false,
      source: { kind: 'column', table: 'order', column, tabs: null, list: { directory: 'order', name: 'OrderList', from: ORIGIN, ...list } },
    }
  }

  it('keeps the original page when the file is different', async () => {
    const result = await createPage(tools, request('indexTabs'))
    expect(result).toEqual({ created: [`${PAGES}order/indexTabs.vue`, LIST], edited: [], notice: null })
    expect(await read(ORIGIN)).toBe(ORIGIN_TEXT)
    expect(await read(LIST)).toContain('match: () => ({ status }),')
    const tabs = await read(`${PAGES}order/indexTabs.vue`)
    expect(tabs).toContain('import OrderList from \'@/pages/order/_ref/OrderList.vue\'')
    expect(tabs).toContain('<OrderList :status="tab" />')
    expect(await read(`${PAGES}report/index.vue`)).toContain('\'../order/index.vue\'')
  })

  it('replaces the original page and retargets its importers', async () => {
    const result = await createPage(tools, request('index'))
    expect(result.created).toEqual([LIST])
    expect(result.edited.toSorted()).toEqual([`${PAGES}dashboard/index.vue`, ORIGIN, `${PAGES}report/index.vue`])
    const tabs = await read(ORIGIN)
    expect(tabs).toContain('<TabPage')
    expect(tabs).toContain('<OrderList :status="tab" />')
    expect(await read(`${PAGES}report/index.vue`)).toContain('import OrderPage from \'@/pages/order/_ref/OrderList.vue\'')
    expect(await read(`${PAGES}dashboard/index.vue`)).toContain('import OrderPage from \'@/pages/order/_ref/OrderList.vue\'')
  })

  it('writes nothing when a check fails', async () => {
    const before = await listProjectFiles(root)
    await expect(createPage(tools, request('indexTabs', {}, 'rows'))).rejects.toThrow('原頁已有 rows')
    await expect(createPage(tools, request('indexTabs', { name: 'Extra' }))).rejects.toThrow('已有檔案')
    await expect(createPage(tools, { ...request('indexTabs'), source: { ...request('indexTabs').source, table: 'other' } as TabsPageRequest['source'] })).rejects.toThrow('找不到表')
    await put('vue-build/src/schema/tables/other.ts', SCHEMA.replace('orderSchema', 'otherSchema'))
    await expect(createPage(tools, { ...request('indexTabs'), source: { ...request('indexTabs').source, table: 'other' } as TabsPageRequest['source'] })).rejects.toThrow('列出的表不是 other')
    expect((await listProjectFiles(root)).filter(file => file !== 'vue-build/src/schema/tables/other.ts')).toEqual(before)
    expect(await read(ORIGIN)).toBe(ORIGIN_TEXT)
  })

  it('rejects an existing file other than the original page', async () => {
    await put(`${PAGES}order/other.vue`, '<template><div /></template>\n')
    await expect(createPage(tools, request('other'))).rejects.toThrow('已有檔案 other.vue')
  })
})
