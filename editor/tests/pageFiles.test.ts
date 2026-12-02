import type { TableSummary } from '../shared/api'
import type { ViewLayout } from '../shared/pageFiles'
import { describe, expect, it } from 'vitest'
import { changeLayout, childPageNameError, childRelationsOf, defaultChildPageName, defaultPageName, defaultPageTitle, defaultView, detailPageFileOf, pageFileOf, pageFolderOf, pageNameError, positionOptions, positionsOf, VIEW_LAYOUTS, viewError } from '../shared/pageFiles'

function summaryOf (types: Record<string, string>, labelColumn: string | null = 'name'): TableSummary {
  return {
    label: '訂單',
    variable: 'orderSchema',
    virtual: false,
    idColumn: null,
    labelColumn,
    searchable: null,
    columns: Object.entries(types).map(([key, type]) => ({ key, label: key === 'name' ? '名稱' : null, type, virtual: false, header: null, refTable: null, options: null })),
  }
}

const plain = summaryOf({ code: 'text', name: 'text', total: 'number' })
const withImage = summaryOf({ code: 'text', name: 'text', photo: 'image' })

describe('page names', () => {
  const paths = [pageFileOf('order', 'index', 'table'), 'vue-build/src/pages/order/_ref/OrderList.vue', 'vue-build/src/pages/order/report/extra.vue']

  it('defaults to index until the table has a default page', () => {
    expect(defaultPageName('order', 'table', paths)).toBe('')
    expect(defaultPageName('customer', 'table', paths)).toBe('index')
  })

  it('accepts letters and digits that start with a letter of either case', () => {
    expect(pageNameError('order', 'gallery2', 'table', paths)).toBeNull()
    expect(pageNameError('order', 'byMonth', 'table', paths)).toBeNull()
    expect(pageNameError('order', 'Gallery', 'table', paths)).toBeNull()
    for (const name of ['', '2nd', 'a-b', '_ref', '[id]', '../x', 'a/b']) {
      expect(pageNameError('order', name, 'table', paths)).not.toBeNull()
    }
  })

  it('rejects an existing file or folder', () => {
    expect(pageNameError('order', 'index', 'table', paths)).toContain('已有檔案')
    expect(pageNameError('order', 'report', 'table', paths)).toContain('已有資料夾')
    expect(pageNameError('customer', 'index', 'table', paths)).toBeNull()
  })
})

describe('referenced screen names', () => {
  const paths = ['vue-build/src/pages/order/_ref/OrderList.vue', 'vue-build/src/pages/order/report/extra.vue']

  it('puts the file in _ref/', () => {
    expect(pageFileOf('order', 'OrderList', 'reference')).toBe('vue-build/src/pages/order/_ref/OrderList.vue')
  })

  it('defaults to the table name with List until the file exists', () => {
    expect(defaultPageName('order', 'reference', paths)).toBe('')
    expect(defaultPageName('customer', 'reference', paths)).toBe('CustomerList')
  })

  it('accepts letters and digits that start with a letter of either case', () => {
    expect(pageNameError('order', 'OrderCards', 'reference', paths)).toBeNull()
    expect(pageNameError('order', 'Report', 'reference', paths)).toBeNull()
    expect(pageNameError('order', 'orderCards', 'reference', paths)).toBeNull()
    for (const name of ['', '2nd', 'A-b', '../X', 'A/b']) {
      expect(pageNameError('order', name, 'reference', paths)).not.toBeNull()
    }
  })

  it('rejects an existing file', () => {
    expect(pageNameError('order', 'OrderList', 'reference', paths)).toContain('已有檔案')
  })
})

describe('detail page names', () => {
  const paths = [pageFileOf('order', 'index', 'row'), 'vue-build/src/pages/order/[id]/items.vue', 'vue-build/src/pages/order/summary.vue']

  it('puts the file in [id]/', () => {
    expect(pageFileOf('order', 'summary', 'row')).toBe('vue-build/src/pages/order/[id]/summary.vue')
    expect(pageFolderOf({ kind: 'detail', table: 'order', name: 'index', title: '', header: null, children: [] })).toBe('row')
  })

  it('defaults to index until the table has a detail page', () => {
    expect(defaultPageName('order', 'row', paths)).toBe('')
    expect(defaultPageName('customer', 'row', paths)).toBe('index')
  })

  it('rejects an existing file in [id]/ only', () => {
    expect(pageNameError('order', 'index', 'row', paths)).toContain('已有檔案')
    expect(pageNameError('order', 'items', 'row', paths)).toContain('已有檔案')
    expect(pageNameError('order', 'summary', 'row', paths)).toBeNull()
    expect(pageNameError('order', 'Summary', 'row', paths)).toBeNull()
    expect(pageNameError('order', '2nd', 'row', paths)).toContain('第一個字為英文字母')
  })

  it('adds 詳細 to the default title', () => {
    expect(defaultPageTitle('detail', '訂單')).toBe('訂單詳細')
    expect(defaultPageTitle('list', '訂單')).toBe('訂單')
  })
})

describe('expanded pages', () => {
  const paths = [detailPageFileOf('order'), 'vue-build/src/pages/order/[id]/line.vue']

  function childOf (label: string | null, columns: TableSummary['columns']): TableSummary {
    return { label, variable: null, virtual: false, idColumn: null, labelColumn: null, searchable: null, columns }
  }

  const ref = (key: string, refTable: string, label: string | null = null, virtual = false) => ({ key, label, type: 'ref', virtual, header: null, refTable, options: null })

  it('lists the ref columns that point to the table in the order of schemas', () => {
    const tables = {
      line: childOf('明細', [ref('order', 'order', '訂單'), ref('product', 'product')]),
      payment: childOf(null, [ref('order', 'order'), ref('refund', 'order', '退款'), ref('total', 'order', null, true)]),
      order: plain,
    }

    expect(childRelationsOf('order', tables, ['payment', 'missing', 'line', 'order'])).toEqual([
      { child: 'payment', ref: 'order', title: 'payment（order）' },
      { child: 'payment', ref: 'refund', title: 'payment（退款）' },
      { child: 'line', ref: 'order', title: '明細（訂單）' },
    ])
    expect(childRelationsOf('product', tables, ['line', 'payment'])).toEqual([{ child: 'line', ref: 'product', title: '明細（product）' }])
    expect(childRelationsOf('customer', tables, ['line', 'payment'])).toEqual([])
  })

  it('puts the file in [id]/ of the parent', () => {
    expect(pageFolderOf({ kind: 'child', table: 'order', child: 'line', ref: 'order', name: 'line', title: '', layout: 'list', view: {}, insert: true })).toBe('row')
  })

  it('defaults to the child table until the file exists', () => {
    expect(defaultChildPageName('order', 'line', paths)).toBe('')
    expect(defaultChildPageName('order', 'payment', paths)).toBe('payment')
  })

  it('rejects index and the files in [id]/', () => {
    expect(childPageNameError('customer', 'index', [])).toContain('index')
    expect(childPageNameError('order', 'line', paths)).toContain('已有檔案')
    expect(childPageNameError('order', 'payment', paths)).toBeNull()
  })

  it('uses the child table name as the default title', () => {
    expect(defaultPageTitle('child', '明細')).toBe('明細')
  })
})

describe('header positions', () => {
  const ids = (summary: TableSummary) => positionsOf('header', summary).map(position => position.id)

  it('has the image position only when the table has an image column', () => {
    expect(ids(plain)).toEqual(['title', 'subtitle', 'summary'])
    expect(ids(withImage)).toEqual(['title', 'subtitle', 'summary', 'image'])
  })

  it('starts with the label column as the title', () => {
    expect(defaultView('header', plain)).toEqual({ title: 'name' })
  })

  it('checks the columns of the positions', () => {
    expect(viewError('header', { subtitle: 'code', image: 'photo' }, withImage)).toBeNull()
    expect(viewError('header', {}, plain)).toBe('請至少選擇一個位置的欄位。')
    expect(viewError('header', { aside: 'total' }, plain)).toContain('aside')
  })
})

describe('view positions', () => {
  const ids = (layout: ViewLayout, summary: TableSummary) => positionsOf(layout, summary).map(position => position.id)

  it('has image positions only when the table has an image column', () => {
    expect(ids('list', plain)).toEqual(['title', 'subtitle', 'summary', 'aside'])
    expect(ids('list', withImage)).toEqual(['title', 'subtitle', 'summary', 'aside', 'image'])
    expect(ids('card', plain)).not.toContain('body.image')
    expect(ids('card', withImage)).toContain('body.image')
  })

  it('offers image columns for image positions and other columns for the rest', () => {
    const title = VIEW_LAYOUTS.list.positions[0]
    const image = VIEW_LAYOUTS.list.positions.at(-1)

    expect(positionOptions(title!, withImage)).toEqual([{ key: 'code', label: 'code' }, { key: 'name', label: '名稱' }])
    expect(positionOptions(image!, withImage)).toEqual([{ key: 'photo', label: 'photo' }])
  })

  it('starts with the label column as the title', () => {
    expect(defaultView('list', plain)).toEqual({ title: 'name' })
    expect(defaultView('card', plain)).toEqual({ 'header.title': 'name' })
  })

  it('uses $label without a label column', () => {
    for (const label of [null, 'missing']) {
      const summary = summaryOf({ code: 'text' }, label)

      expect(defaultView('list', summary)).toEqual({ title: '$label' })
      expect(positionOptions(VIEW_LAYOUTS.list.positions[0]!, summary).map(option => option.key)).toEqual(['code', '$label'])
      expect(viewError('list', { title: '$label' }, summary)).toBeNull()
    }
  })

  it('keeps the positions that both layouts have', () => {
    const view = { title: 'code', summary: 'total' }

    expect(changeLayout(view, 'gallery', plain)).toEqual({ title: 'code' })
    expect(changeLayout(view, 'card', plain)).toEqual({ 'header.title': 'name' })
  })

  it('checks the columns of the positions', () => {
    expect(viewError('list', { title: 'name', aside: 'total' }, plain)).toBeNull()
    expect(viewError('list', {}, plain)).toBe('請至少選擇一個位置的欄位。')
    expect(viewError('list', { title: 'missing' }, plain)).toContain('missing')
    expect(viewError('list', { image: 'name' }, withImage)).toContain('圖片')
    expect(viewError('list', { title: 'photo' }, withImage)).toContain('photo')
    expect(viewError('profile', { aside: 'total' }, plain)).toContain('aside')
    expect(viewError('list', { title: '$label' }, plain)).toContain('$label')
  })
})
