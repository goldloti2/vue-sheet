import type { PageTools } from '../server/pages'
import type { ChartGroupSpec, ChartSpec, ChartValueSpec } from '../shared/chartPages'
import type { ChartPageRequest, ChildBlockRequest, ChildPageRequest, DetailPageRequest, ListLayout, ListPageRequest, NewPageRequest } from '../shared/pageFiles'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadSfcParser } from '../server/childListEdits'
import { createPage } from '../server/pages'
import { listProjectFiles } from '../server/projectFiles'
import { replaceOnce } from '../server/templates'
import { loadTypeScript } from '../server/vueBuild'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

const SCHEMA = `export const orderSchema: TableSchema<OrderRow> = {
  tableLabel: '訂單',
  labelColumn: 'title',
  columns: [
    { key: 'title', label: '品名', type: 'text' },
    { key: 'total', label: '總額', type: 'number' },
    { key: 'photo', label: '照片', type: 'image' },
  ],
}
`

// 暫存資料夾中的小專案。範本自 repo 複製，只讀取
let root: string
let tools: PageTools

async function put (file: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true })
  await writeFile(path.join(root, file), text)
}

async function putActions (names: string): Promise<void> {
  await put('vue-build/src/composables/actions/useOrderActions.ts', `export function useOrderActions () {\n  return { ${names} }\n}\n`)
}

const read = (file: string) => readFile(path.join(root, file), 'utf8')

const PAGE = 'vue-build/src/pages/order/index.vue'

async function create (overrides: Partial<ListPageRequest> = {}): Promise<string> {
  const { created } = await createPage(tools, { kind: 'list', table: 'order', directory: 'order', name: 'index', reference: false, title: '訂單', layout: 'list', view: { title: 'title' }, ...overrides })
  return read(created[0]!)
}

const DETAIL = 'vue-build/src/pages/order/[id]/index.vue'

async function createDetail (overrides: Partial<DetailPageRequest> = {}): Promise<string> {
  const { created } = await createPage(tools, { kind: 'detail', table: 'order', name: 'index', title: '訂單詳細', header: { title: 'title' }, children: [], ...overrides })
  return read(created[0]!)
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'editor-pages-'))
  await cp(path.join(repoRoot, 'vue-build/template/pages'), path.join(root, 'vue-build/template/pages'), { recursive: true })
  await put('vue-build/src/schema/tables/order.ts', SCHEMA)
  await put('vue-build/src/composables/actions/index.ts', 'export const tableActions = {\n  order: useOrderActions,\n}\n')
  await putActions('new: 1, bulkDelete: 1, edit, delete: 1')
  const vueBuild = path.join(repoRoot, 'vue-build')
  tools = { ts: await loadTypeScript(vueBuild), sfc: await loadSfcParser(vueBuild), root, format: async (_file, text) => text }
}, 30_000)

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('createPage', () => {
  it.each<ListLayout>(['list', 'profile', 'gallery'])('copies the list template for %s', async layout => {
    const text = await create({ layout, view: { title: 'title', image: 'photo' } })

    expect(text.startsWith('<route lang="json5">\n{ meta: { title: \'訂單\' } }')).toBe(true)
    expect(text).toContain(`    item="${layout}"\n`)
    expect(text).toContain('defineView(\'order\', {\n    title: \'title\',\n    image: \'photo\',\n  })')
    expect(text).toContain('const { new: newAction, bulkDelete } = useActions(\'order\', { list: { selection, match } })')
    expect(text).toContain(':row-to="row => `/order/${row.id}`"')
  })

  it('copies the card template', async () => {
    const text = await create({ layout: 'card', view: { 'body.summary': 'total', 'header.title': 'title', 'body.image': 'photo' } })

    expect(text).toContain('    item="card"\n')
    expect(text).toContain([
      'defineCardView(\'order\', {',
      '    header: { title: \'title\' },',
      '    body: { image: \'photo\', summary: \'total\' },',
      '    actions: row => [{ ...edit(row), display: \'text\' }, null, null, remove(row)],',
      '  })',
    ].join('\n'))
    expect(text).toContain('const { new: newAction, bulkDelete, edit, delete: remove } = useActions(\'order\', { list: { selection, match } })')
  })

  it('leaves out a card layer without positions', async () => {
    expect(await create({ layout: 'card', view: { 'body.title': 'title' } })).not.toContain('header:')
  })

  it.each<ListLayout>(['list', 'profile', 'gallery', 'card'])('leaves no placeholder and no template column in %s', async layout => {
    const text = await create({ layout, view: { [layout === 'card' ? 'header.title' : 'title']: 'title' } })

    expect(text).not.toContain('複製到')
    expect(text).not.toContain('__')
    expect(text).not.toContain('範本')
    expect(text).not.toMatch(/'(?:name|date|amount|status)'/)
  })

  it('writes the file name and escapes the title', async () => {
    const { created } = await createPage(tools, { kind: 'list', table: 'order', directory: 'order', name: 'byMonth', reference: false, title: ' 訂單\'$& ', layout: 'list', view: { title: 'title' } })

    expect(created).toEqual(['vue-build/src/pages/order/byMonth.vue'])
    expect(await read(created[0]!)).toContain(String.raw`{ meta: { title: '訂單\'$&' } }`)
  })
})

describe('referenced screens', () => {
  it.each<ListLayout>(['list', 'profile', 'gallery', 'card'])('writes %s to _ref/ without the route block', async layout => {
    const view = { [layout === 'card' ? 'header.title' : 'title']: 'title' }
    const { created } = await createPage(tools, { kind: 'list', table: 'order', directory: 'order', name: 'OrderList', reference: true, title: '', layout, view })
    const text = await read(created[0]!)
    const page = await create({ name: 'byMonth', layout, view })

    expect(created).toEqual(['vue-build/src/pages/order/_ref/OrderList.vue'])
    expect(text.startsWith('<script lang="ts" setup>\n')).toBe(true)
    expect(text).not.toContain('<route')
    expect(text).toBe(page.slice(page.indexOf('<script')))
  })

  it('keeps the missing actions out', async () => {
    await putActions('')

    const text = await read((await createPage(tools, { kind: 'list', table: 'order', directory: 'order', name: 'OrderList', reference: true, title: '', layout: 'list', view: { title: 'title' } })).created[0]!)

    expect(text).not.toContain('useActions')
    expect(text).not.toContain(':fab')
  })

  it('accepts a name that starts with a lower case letter', async () => {
    await create({ name: 'orderList', reference: true, title: '' })

    expect(await listProjectFiles(root)).toContain('vue-build/src/pages/order/_ref/orderList.vue')
  })

  it('rejects a name that starts with a digit', async () => {
    const before = await listProjectFiles(root)

    await expect(create({ name: '1List', reference: true, title: '' })).rejects.toThrow('第一個字為英文字母')
    expect(await listProjectFiles(root)).toEqual(before)
  })
})

describe('missing actions', () => {
  it('has no FAB without new', async () => {
    await putActions('bulkDelete: 1')
    const text = await create()

    expect(text).not.toContain(':fab')
    expect(text).toContain('const { bulkDelete } = useActions(\'order\', { list: { selection, match } })')
    expect(text).toContain(':app-bar="[bulkDelete]"')
  })

  it('has no multi-selection without bulkDelete', async () => {
    await putActions('new: 1')
    const text = await create()

    expect(text).not.toMatch(/:app-bar|:selection|長按多選/)
    expect(text).toContain('const { new: newAction } = useActions(\'order\', { list: { selection, match } })')
    expect(text).toContain('const { rows, loading, error, selection, match } = useListPage(\'order\')')
  })

  it.each([
    ['edit', '[{ ...edit(row), display: \'text\' }, null, null, null]', '{ edit }'],
    ['delete: 1', '[null, null, null, remove(row)]', '{ delete: remove }'],
  ])('leaves an empty card action when only %s exists', async (names, actions, destructured) => {
    await putActions(names)
    const text = await create({ layout: 'card', view: { 'header.title': 'title' } })

    expect(text).toContain(`actions: row => ${actions},`)
    expect(text).toContain(`const ${destructured} = useActions('order')`)
    expect(text).toContain('const { rows, loading, error } = useListPage(\'order\')')
  })

  it.each<ListLayout>(['list', 'card'])('does not call useActions when %s uses no action', async layout => {
    await putActions('goToParent')
    const text = await create({ layout, view: { [layout === 'card' ? 'header.title' : 'title']: 'title' } })

    expect(text).not.toMatch(/useActions|newAction|bulkDelete|:selection|actions: row/)
    expect(text).toContain('const { rows, loading, error } = useListPage(\'order\')')
  })

  it('has no action when the table is not in tableActions', async () => {
    await put('vue-build/src/composables/actions/index.ts', 'export const tableActions = {\n}\n')

    expect(await create()).not.toContain('useActions')
  })

  it('keeps every action when the names cannot be read', async () => {
    await put('vue-build/src/composables/actions/useOrderActions.ts', 'export function useOrderActions () {\n  return shared()\n}\n')

    expect(await create()).toContain('const { new: newAction, bulkDelete } = useActions(')
  })
})

describe('detail pages', () => {
  it('copies the detail template', async () => {
    const text = await createDetail({ header: { summary: 'total', title: 'title', image: 'photo' } })

    expect(text.startsWith('<route lang="json5">\n{ meta: { title: \'訂單詳細\' } }')).toBe(true)
    expect(text).toContain('const { id, row, loading, error } = useRecordPage(\'order\')')
    expect(text).toContain('const header = defineView(\'order\', { title: \'title\', summary: \'total\', image: \'photo\' })')
    expect(text).toContain('const { delete: remove, edit } = useActions(\'order\')')
    expect(text).toContain('    :header="header"\n')
    expect(text).toContain('    table="order"\n')
  })

  it('writes index.vue and other files to [id]/', async () => {
    const { created } = await createPage(tools, { kind: 'detail', table: 'order', name: 'summary', title: '訂單摘要', header: { title: 'title' }, children: [] })

    expect(created).toEqual(['vue-build/src/pages/order/[id]/summary.vue'])
    expect(await createDetail()).toContain('訂單詳細')
    expect(await listProjectFiles(root)).toContain(DETAIL)
  })

  it('leaves no placeholder and no template column', async () => {
    const text = await createDetail()

    expect(text).not.toContain('複製到')
    expect(text).not.toContain('__')
    expect(text).not.toContain('範本')
    expect(text).not.toMatch(/'(?:name|date)'/)
  })

  it('has no header when the header is null', async () => {
    const text = await createDetail({ header: null })

    expect(text).not.toMatch(/defineView|header/)
    expect(text).toContain('const { delete: remove, edit } = useActions(\'order\')\n</script>')
  })

  it.each([
    ['edit', '{ edit }', ':fab="[edit]"', ':app-bar'],
    ['delete: 1', '{ delete: remove }', ':app-bar="[remove]"', ':fab'],
  ])('keeps only the existing actions when only %s exists', async (names, destructured, kept, removed) => {
    await putActions(names)
    const text = await createDetail()

    expect(text).toContain(`const ${destructured} = useActions('order')`)
    expect(text).toContain(kept)
    expect(text).not.toContain(removed)
  })

  it('leaves out the deleted row note without delete', async () => {
    await putActions('edit')

    expect(await createDetail()).not.toContain('刪除此列後自動離開')
  })

  it.each([
    ['no action', 'goToParent'],
    ['no registered action', null],
  ])('does not call useActions with %s', async (_name, names) => {
    await (names === null ? put('vue-build/src/composables/actions/index.ts', 'export const tableActions = {\n}\n') : putActions(names))
    const text = await createDetail({ header: null })

    expect(text).not.toMatch(/useActions|:fab|:app-bar/)
    expect(text).toContain('const { id, row, loading, error } = useRecordPage(\'order\')\n</script>')
  })

  it.each<[string, Partial<DetailPageRequest>]>([
    ['an empty header', { header: {} }],
    ['an image in the title', { header: { title: 'photo' } }],
    ['a position of the list', { header: { aside: 'total' } }],
    ['an empty title', { title: '' }],
    ['a name that starts with a digit', { name: '2nd' }],
  ])('rejects %s', async (_name, overrides) => {
    const before = await listProjectFiles(root)

    await expect(createDetail(overrides)).rejects.toThrow()
    expect(await listProjectFiles(root)).toEqual(before)
  })

  it('keeps an existing detail page', async () => {
    await put(DETAIL, 'existing')

    await expect(createDetail()).rejects.toThrow('已有檔案 index.vue。')
    expect(await read(DETAIL)).toBe('existing')
  })
})

const LINE_SCHEMA = `export const lineSchema: TableSchema<LineRow> = {
  tableLabel: '明細',
  labelColumn: 'item',
  columns: [
    { key: 'item', label: '品名', type: 'text' },
    { key: 'order', label: '訂單', type: 'ref', refTable: 'order' },
    { key: 'photo', label: '照片', type: 'image' },
  ],
}
`

const CHILD = 'vue-build/src/pages/order/[id]/line.vue'

describe('expanded pages', () => {
  async function putLineActions (names: string): Promise<void> {
    await put('vue-build/src/composables/actions/useLineActions.ts', `export function useLineActions () {\n  return { ${names} }\n}\n`)
  }

  function createChild (overrides: Partial<ChildPageRequest> = {}) {
    return createPage(tools, { kind: 'child', table: 'order', child: 'line', ref: 'order', name: 'line', title: '明細', layout: 'list', view: { title: 'item' }, insert: false, ...overrides })
  }

  async function childText (overrides: Partial<ChildPageRequest> = {}): Promise<string> {
    return read((await createChild(overrides)).created[0]!)
  }

  beforeEach(async () => {
    await put('vue-build/src/schema/tables/line.ts', LINE_SCHEMA)
    await put('vue-build/src/composables/actions/index.ts', 'export const tableActions = {\n  order: useOrderActions,\n  line: useLineActions,\n}\n')
    await putLineActions('new: 1, edit, delete: 1')
  })

  it.each<ListLayout>(['list', 'profile', 'gallery'])('copies the expanded page template for %s', async layout => {
    const result = await createChild({ layout, view: { title: 'item', image: 'photo' } })
    const text = await read(result.created[0]!)

    expect(result).toEqual({ created: [CHILD], edited: [], notice: null })
    expect(text.startsWith('<route lang="json5">\n{ meta: { title: \'明細\' } }')).toBe(true)
    expect(text).toContain('const { id, row, loading, error } = useRecordPage(\'order\')')
    expect(text).toContain('const view = defineView(\'line\', { title: \'item\', image: \'photo\' })')
    expect(text).toContain('const { new: newAction } = useActions(\'line\', { defaults: () => ({ order: id.value }) })')
    expect(text).toContain(`    item="${layout}"\n`)
    expect(text).toContain('    :rows="row?.$line_order ?? []"\n')
    expect(text).toContain(':row-to="child => `/line/${child.id}`"')
  })

  it('copies the card template of the expanded page', async () => {
    const text = await childText({ layout: 'card', view: { 'header.title': 'item', 'body.image': 'photo' } })

    expect(text).toContain([
      'defineCardView(\'line\', {',
      '    header: { title: \'item\' },',
      '    body: { image: \'photo\' },',
      '    actions: child => [{ ...edit(child), display: \'text\' }, null, null, remove(child)],',
      '  })',
    ].join('\n'))
    expect(text).toContain('const { new: newAction, edit, delete: remove } = useActions(\'line\', { defaults: () => ({ order: id.value }) })')
    expect(text).toContain('    item="card"\n')
    expect(text).toContain('    :rows="row?.$line_order ?? []"\n')
  })

  it.each<ListLayout>(['list', 'profile', 'gallery', 'card'])('leaves no placeholder and no template column in %s', async layout => {
    const text = await childText({ layout, view: { [layout === 'card' ? 'header.title' : 'title']: 'item' } })

    expect(text).not.toContain('複製到')
    expect(text).not.toContain('__')
    expect(text).not.toContain('子表\'')
    expect(text).not.toMatch(/'(?:name|date|amount)'/)
  })

  it('has no FAB and no default value without new', async () => {
    await putLineActions('edit, delete: 1')
    const text = await childText({ layout: 'card', view: { 'header.title': 'item' } })

    expect(text).not.toMatch(/:fab|defaults|newAction|於此新增/)
    expect(text).toContain('const { row, loading, error } = useRecordPage(\'order\')')
    expect(text).toContain('const { edit, delete: remove } = useActions(\'line\')\n')
  })

  it('leaves an empty card action when only edit exists', async () => {
    await putLineActions('new: 1, edit')

    expect(await childText({ layout: 'card', view: { 'header.title': 'item' } })).toContain('actions: child => [{ ...edit(child), display: \'text\' }, null, null, null],')
  })

  it.each<ListLayout>(['list', 'card'])('does not call useActions when %s uses no action', async layout => {
    await putLineActions('goToOrder')
    const text = await childText({ layout, view: { [layout === 'card' ? 'header.title' : 'title']: 'item' } })

    expect(text).not.toMatch(/useActions|:fab|actions: child|\{ id,/)
    expect(text).toContain('const { row, loading, error } = useRecordPage(\'order\')')
  })

  it.each<[string, Partial<ChildPageRequest>]>([
    ['a column that is not a ref', { ref: 'item' }],
    ['a ref to another table', { table: 'line', ref: 'order', name: 'sub' }],
    ['a column of the parent', { view: { title: 'total' } }],
    ['the name index', { name: 'index' }],
    ['a missing child table', { child: 'missing' }],
    ['an empty title', { title: '' }],
  ])('rejects %s', async (_name, overrides) => {
    const before = await listProjectFiles(root)

    await expect(createChild(overrides)).rejects.toThrow()
    expect(await listProjectFiles(root)).toEqual(before)
  })

  it('keeps an existing file', async () => {
    await put(CHILD, 'existing')

    await expect(createChild()).rejects.toThrow('已有檔案 line.vue。')
    expect(await read(CHILD)).toBe('existing')
  })

  it('puts the block in the detail page', async () => {
    await createDetail()
    const result = await createChild({ insert: true })
    const detail = await read(DETAIL)

    expect(result).toEqual({ created: [CHILD], edited: [DETAIL], notice: null })
    expect(detail).toContain('  import ChildList from \'@/components/ui/page/ChildList.vue\'\n  import LinePage from \'./line.vue\'\n')
    expect(detail).toContain('    <template #$line_order="{ row: parent }">\n      <ChildList title="明細" :to="`/order/${parent.id}/line`">\n        <LinePage />\n      </ChildList>\n    </template>\n  </DetailPage>')
  })

  it('declares the getter of the child rows in the Row of the parent', async () => {
    const parent = `import type { RowBase, TableSchema } from '../types'\n\nexport interface OrderRow extends RowBase {\n  title: string | null\n}\n\n${SCHEMA}`
    await put('vue-build/src/schema/tables/order.ts', parent)
    await put('vue-build/src/schema/tables/line.ts', `import type { RowBase, TableSchema } from '../types'\n\nexport interface LineRow extends RowBase {\n  item: string | null\n}\n\n${LINE_SCHEMA}`)
    const result = await createChild()
    const text = await read('vue-build/src/schema/tables/order.ts')

    expect(result.edited).toEqual(['vue-build/src/schema/tables/order.ts'])
    expect(text).toContain('import type { LineRow } from \'./line\'\n')
    expect(text).toContain('  title: string | null\n  readonly $line_order: LineRow[]\n}')

    const again = await createChild({ name: 'lines' })

    expect(again.edited).toEqual([])
    expect(await read('vue-build/src/schema/tables/order.ts')).toBe(text)
  })

  it('does not import the Row of the table itself', async () => {
    await put('vue-build/src/schema/tables/order.ts', `import type { RowBase, TableSchema } from '../types'\n\nexport interface OrderRow extends RowBase {\n  title: string | null\n}\n\n${SCHEMA.replace('    { key: \'photo\'', '    { key: \'parent\', label: \'上層\', type: \'ref\', refTable: \'order\' },\n    { key: \'photo\'')}`)
    await createPage(tools, { kind: 'child', table: 'order', child: 'order', ref: 'parent', name: 'children', title: '下層', layout: 'list', view: { title: 'title' }, insert: false })
    const text = await read('vue-build/src/schema/tables/order.ts')

    expect(text).toContain('  readonly $order_parent: OrderRow[]\n}')
    expect(text).not.toContain('./order')
  })

  it('does not change the detail page without insert', async () => {
    const before = await createDetail()

    expect((await createChild()).edited).toEqual([])
    expect(await read(DETAIL)).toBe(before)
  })

  it.each([
    ['there is no detail page', null, '沒有詳細頁'],
    ['the detail page cannot be read', '<template>\n  <div />\n</template>\n', '<script setup>'],
  ])('creates only the expanded page when %s', async (_name, detail, reason) => {
    if (detail !== null) {
      await put(DETAIL, detail)
    }
    const result = await createChild({ insert: true })

    expect(result.created).toEqual([CHILD])
    expect(result.edited).toEqual([])
    expect(result.notice).toContain(reason)
    if (detail !== null) {
      expect(await read(DETAIL)).toBe(detail)
    }
  })
})

describe('detail pages with child lists', () => {
  const NOTE_SCHEMA = `export const noteSchema: TableSchema<NoteRow> = {
  tableLabel: '備註',
  labelColumn: 'text',
  columns: [
    { key: 'text', label: '內容', type: 'text' },
    { key: 'order', label: '訂單', type: 'ref', refTable: 'order' },
  ],
}
`
  const NOTE = 'vue-build/src/pages/order/[id]/note.vue'
  const lineBlock: ChildBlockRequest = { child: 'line', ref: 'order', name: 'line', title: '明細', page: { layout: 'list', view: { title: 'item' } } }
  const noteBlock: ChildBlockRequest = { child: 'note', ref: 'order', name: 'note', title: '備註', page: { layout: 'card', view: { 'header.title': 'text' } } }

  beforeEach(async () => {
    await put('vue-build/src/schema/tables/line.ts', LINE_SCHEMA)
    await put('vue-build/src/schema/tables/note.ts', NOTE_SCHEMA)
  })

  it('creates the expanded page and puts its block in the detail page', async () => {
    await put('vue-build/src/schema/tables/order.ts', `import type { RowBase, TableSchema } from '../types'\n\nexport interface OrderRow extends RowBase {\n  title: string | null\n}\n\n${SCHEMA}`)
    await put('vue-build/src/schema/tables/line.ts', `import type { RowBase, TableSchema } from '../types'\n\nexport interface LineRow extends RowBase {\n  item: string | null\n}\n\n${LINE_SCHEMA}`)
    const result = await createPage(tools, { kind: 'detail', table: 'order', name: 'index', title: '訂單詳細', header: { title: 'title' }, children: [lineBlock] })
    const detail = await read(DETAIL)

    expect(result).toEqual({ created: [DETAIL, CHILD], edited: ['vue-build/src/schema/tables/order.ts'], notice: null })
    expect(detail).toContain('  import ChildList from \'@/components/ui/page/ChildList.vue\'\n')
    expect(detail).toContain('  import LinePage from \'./line.vue\'\n')
    expect(detail).toContain('  >\n    <template #$line_order="{ row: parent }">\n      <ChildList title="明細" :to="`/order/${parent.id}/line`">\n        <LinePage />\n      </ChildList>\n    </template>\n  </DetailPage>')
    expect(await read(CHILD)).toContain('    :rows="row?.$line_order ?? []"\n')
    expect(await read('vue-build/src/schema/tables/order.ts')).toContain('  readonly $line_order: LineRow[]\n}')
  })

  it('puts the blocks in the order of the request', async () => {
    const result = await createPage(tools, { kind: 'detail', table: 'order', name: 'index', title: '訂單詳細', header: { title: 'title' }, children: [noteBlock, lineBlock] })
    const detail = await read(DETAIL)

    expect(result.created).toEqual([DETAIL, NOTE, CHILD])
    expect(detail.indexOf('<NotePage />')).toBeLessThan(detail.indexOf('<LinePage />'))
    expect(await read(NOTE)).toContain('defineCardView(\'note\'')
  })

  it('uses an existing expanded page', async () => {
    const existing = '<template>\n  <ListPage :rows="row?.$line_order ?? []" table="line" />\n</template>\n'
    await put(CHILD, existing)
    const result = await createPage(tools, { kind: 'detail', table: 'order', name: 'index', title: '訂單詳細', header: { title: 'title' }, children: [{ ...lineBlock, page: null }] })

    expect(result.created).toEqual([DETAIL])
    expect(await read(DETAIL)).toContain('<ChildList title="明細" :to="`/order/${parent.id}/line`">')
    expect(await read(CHILD)).toBe(existing)
  })

  it('puts the blocks in a detail page without a header', async () => {
    const text = await createDetail({ header: null, children: [lineBlock] })

    expect(text).not.toContain(':header')
    expect(text).toContain('<LinePage />')
  })

  it.each<[string, ChildBlockRequest[], string, string | null]>([
    ['a missing existing page', [{ ...lineBlock, page: null }], '找不到展開頁 line.vue。', null],
    ['an existing page of another relation', [{ ...lineBlock, page: null }], '沒有讀取 $line_order', '<template>\n  <ListPage :rows="row?.$line_orderItem ?? []" />\n</template>\n'],
    ['a new page over an existing file', [lineBlock], '已有檔案 line.vue。', 'existing'],
    ['a repeated name', [lineBlock, { ...noteBlock, name: 'line' }], '檔名 line 重複。', null],
    ['the name of the detail page', [{ ...lineBlock, name: 'summary' }], '檔名 summary 重複。', null],
    ['a column that does not point to the table', [{ ...lineBlock, ref: 'item' }], '不是指向 order 的 ref 欄位', null],
  ])('rejects %s and writes nothing', async (_name, children, message, existing) => {
    if (existing !== null) {
      await put(CHILD, existing)
    }
    const before = await listProjectFiles(root)

    await expect(createPage(tools, { kind: 'detail', table: 'order', name: 'summary', title: '訂單摘要', header: { title: 'title' }, children })).rejects.toThrow(message)
    expect(await listProjectFiles(root)).toEqual(before)
  })
})

describe('chart pages', () => {
  const CHART = 'vue-build/src/pages/order/chart.vue'

  const group = (key: string, patch: Partial<ChartGroupSpec> = {}): ChartGroupSpec =>
    ({ key, unit: null, bins: null, order: { by: 'group', direction: 'asc' }, limit: null, excludeBlank: false, separator: null, ...patch })
  const value = (patch: Partial<ChartValueSpec> = {}): ChartValueSpec =>
    ({ stat: 'count', key: null, label: '', percent: false, separator: null, type: null, axis: 'left', sign: false, suffix: '', textColor: null, ...patch })
  const chart = (patch: Partial<ChartSpec> = {}): ChartSpec =>
    ({ type: 'bar', group: group('status'), series: null, x: null, y: null, r: null, values: [value()], stacked: false, horizontal: false, colors: [], ...patch })

  async function createChart (overrides: Partial<ChartPageRequest> = {}): Promise<string> {
    const { created } = await createPage(tools, { kind: 'chart', table: 'order', directory: 'order', name: 'chart', reference: false, title: '訂單圖表', chart: chart(), ...overrides })
    return read(created[0]!)
  }

  beforeEach(async () => {
    await put('vue-build/src/schema/tables/order.ts', `export const orderSchema: TableSchema<OrderRow> = {
  tableLabel: '訂單',
  columns: [
    { key: 'status', label: '狀態', type: 'select', options: ['新', '完成'] },
    { key: 'date', label: '日期', type: 'date' },
    { key: 'total', label: '總額', type: 'number' },
    { key: 'time', label: '時間', type: 'duration' },
  ],
}
`)
  })

  it('copies the chart template', async () => {
    const text = await createChart()

    expect(text.startsWith('<route lang="json5">\n{ meta: { title: \'訂單圖表\' } }')).toBe(true)
    expect(text).toContain('defineChart(\'order\', {\n    type: \'bar\',\n    group: { key: \'status\' },\n    values: [{ stat: \'count\' }],\n  })')
    expect(text).toContain('  // 可填的項目依 type 而定')
    expect(text).toContain('ignoreFilter: chart.filterKeys')
    expect(text).not.toContain('__table__')
    expect(text).not.toContain('各狀態')
  })

  it('writes the items that differ from the defaults', async () => {
    const text = await createChart({
      chart: chart({
        group: group('total', { bins: 3, order: { by: 'value', direction: 'desc' }, limit: 5, excludeBlank: true, separator: false }),
        series: group('date', { unit: 'month', order: { by: 'group', direction: 'desc' } }),
        values: [value({ label: '筆數', percent: true }), value({ stat: 'sum', key: 'total', type: 'line', axis: 'right', separator: true }), value({ type: 'bar' })],
        stacked: true,
        horizontal: true,
        colors: [{ name: '(總額)', color: 'red' }, { name: 'chartBlank', color: 'grey' }],
      }),
    })

    expect(text).toContain('    group: { key: \'total\', bins: 3, order: { by: \'value\', direction: \'desc\' }, limit: 5, excludeBlank: true, separator: false },\n')
    expect(text).toContain('    series: { key: \'date\', unit: \'month\', order: { direction: \'desc\' } },\n')
    expect(text).toContain('    values: [{ stat: \'count\', label: \'筆數\', percent: true }, { stat: \'sum\', key: \'total\', separator: true, type: \'line\', axis: \'right\' }, { stat: \'count\' }],\n')
    expect(text).toContain('    stacked: true,\n    horizontal: true,\n')
    expect(text).toContain('    colors: { \'(總額)\': \'red\', chartBlank: \'grey\' },\n')
  })

  it('writes the format of a stat chart', async () => {
    const text = await createChart({ chart: chart({ type: 'stat', group: null, values: [value({ sign: true, suffix: '件', textColor: 'green' })] }) })

    expect(text).toContain('    type: \'stat\',\n    values: [{ stat: \'count\', sign: true, suffix: \'件\', textColor: \'green\' }],\n  })')
  })

  it('writes the coordinates of a bubble chart', async () => {
    const text = await createChart({ chart: chart({ type: 'bubble', group: null, values: [], x: 'date', y: 'total', r: 'total', series: group('status') }) })

    expect(text).toContain('    type: \'bubble\',\n    series: { key: \'status\' },\n    x: \'date\',\n    y: \'total\',\n    r: \'total\',\n  })')
  })

  it('writes a referenced chart without a route', async () => {
    const { created } = await createPage(tools, { kind: 'chart', table: 'order', directory: 'order', name: 'OrderChart', reference: true, title: '', chart: chart() })

    expect(created).toEqual(['vue-build/src/pages/order/_ref/OrderChart.vue'])
    expect(await read(created[0]!)).not.toContain('<route')
  })

  it('creates a chart of a table without actions', async () => {
    await put('vue-build/src/composables/actions/index.ts', 'export const tableActions = {}\n')

    expect(await createChart()).toContain('<ChartPage')
  })

  it('rejects a chart that cannot be drawn', async () => {
    await expect(createChart({ chart: chart({ group: null }) })).rejects.toThrow('請選擇分組的欄位。')
    await expect(createChart({ chart: chart({ group: group('date') }) })).rejects.toThrow('請選擇分組的單位。')
    expect(await listProjectFiles(root)).not.toContain(CHART)
  })
})

describe('invalid requests', () => {
  it.each<[string, Partial<ListPageRequest>]>([
    ['a bad file name', { name: '../x' }],
    ['an empty title', { title: ' ' }],
    ['a missing table', { table: 'missing' }],
    ['a missing column', { view: { title: 'missing' } }],
    ['an empty view', { view: {} }],
    ['a missing layout', { layout: 'table' as ListLayout }],
  ])('rejects %s', async (_name, overrides) => {
    const before = await listProjectFiles(root)

    await expect(create(overrides)).rejects.toThrow()
    expect(await listProjectFiles(root)).toEqual(before)
  })

  it('keeps an existing page', async () => {
    await put(PAGE, 'existing')

    await expect(create()).rejects.toThrow('已有檔案 index.vue。')
    expect(await read(PAGE)).toBe('existing')
  })

  it('rejects a missing kind', async () => {
    await expect(createPage(tools, { kind: 'gauge' } as unknown as NewPageRequest)).rejects.toThrow('gauge')
  })

  it('fails when the template has changed', () => {
    expect(() => replaceOnce('abc', /x/, () => '')).toThrow('範本中找不到 x。')
  })
})
