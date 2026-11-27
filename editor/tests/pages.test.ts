import type { ProjectTools } from '../server/templates'
import type { DetailPageRequest, ListLayout, ListPageRequest, NewPageRequest } from '../shared/pageFiles'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
let tools: ProjectTools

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
  const { created } = await createPage(tools, { kind: 'list', table: 'order', name: 'index', reference: false, title: '訂單', layout: 'list', view: { title: 'title' }, ...overrides })
  return read(created[0]!)
}

const DETAIL = 'vue-build/src/pages/order/[id]/index.vue'

async function createDetail (overrides: Partial<DetailPageRequest> = {}): Promise<string> {
  const { created } = await createPage(tools, { kind: 'detail', table: 'order', name: 'index', title: '訂單詳細', header: { title: 'title' }, ...overrides })
  return read(created[0]!)
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'editor-pages-'))
  await cp(path.join(repoRoot, 'vue-build/template/pages'), path.join(root, 'vue-build/template/pages'), { recursive: true })
  await put('vue-build/src/schema/tables/order.ts', SCHEMA)
  await put('vue-build/src/composables/actions/index.ts', 'export const tableActions = {\n  order: useOrderActions,\n}\n')
  await putActions('new: 1, bulkDelete: 1, edit, delete: 1')
  tools = { ts: await loadTypeScript(path.join(repoRoot, 'vue-build')), root, format: async (_file, text) => text }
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
    const { created } = await createPage(tools, { kind: 'list', table: 'order', name: 'byMonth', reference: false, title: ' 訂單\'$& ', layout: 'list', view: { title: 'title' } })

    expect(created).toEqual(['vue-build/src/pages/order/byMonth.vue'])
    expect(await read(created[0]!)).toContain(String.raw`{ meta: { title: '訂單\'$&' } }`)
  })
})

describe('referenced screens', () => {
  it.each<ListLayout>(['list', 'profile', 'gallery', 'card'])('writes %s to _ref/ without the route block', async layout => {
    const view = { [layout === 'card' ? 'header.title' : 'title']: 'title' }
    const { created } = await createPage(tools, { kind: 'list', table: 'order', name: 'OrderList', reference: true, title: '', layout, view })
    const text = await read(created[0]!)
    const page = await create({ name: 'byMonth', layout, view })

    expect(created).toEqual(['vue-build/src/pages/order/_ref/OrderList.vue'])
    expect(text.startsWith('<script lang="ts" setup>\n')).toBe(true)
    expect(text).not.toContain('<route')
    expect(text).toBe(page.slice(page.indexOf('<script')))
  })

  it('keeps the missing actions out', async () => {
    await putActions('')

    const text = await read((await createPage(tools, { kind: 'list', table: 'order', name: 'OrderList', reference: true, title: '', layout: 'list', view: { title: 'title' } })).created[0]!)

    expect(text).not.toContain('useActions')
    expect(text).not.toContain(':fab')
  })

  it('rejects a name that starts with a lower case letter', async () => {
    const before = await listProjectFiles(root)

    await expect(create({ name: 'orderList', reference: true, title: '' })).rejects.toThrow('大寫')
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
    const { created } = await createPage(tools, { kind: 'detail', table: 'order', name: 'summary', title: '訂單摘要', header: { title: 'title' } })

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
    ['an upper case name', { name: 'Summary' }],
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
    await expect(createPage(tools, { kind: 'chart' } as unknown as NewPageRequest)).rejects.toThrow('chart')
  })

  it('fails when the template has changed', () => {
    expect(() => replaceOnce('abc', /x/, () => '')).toThrow('範本中找不到 x。')
  })
})
