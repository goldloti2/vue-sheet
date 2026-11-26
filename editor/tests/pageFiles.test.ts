import type { TableSummary } from '../shared/api'
import { describe, expect, it } from 'vitest'
import { changeLayout, defaultPageName, defaultView, LIST_LAYOUTS, pageFileOf, pageNameError, positionOptions, positionsOf, viewError } from '../shared/pageFiles'

function summaryOf (types: Record<string, string>, labelColumn: string | null = 'name'): TableSummary {
  return {
    label: '訂單',
    variable: 'orderSchema',
    virtual: false,
    idColumn: null,
    labelColumn,
    columns: Object.entries(types).map(([key, type]) => ({ key, label: key === 'name' ? '名稱' : null, type, virtual: false, header: null, refTable: null })),
  }
}

const plain = summaryOf({ code: 'text', name: 'text', total: 'number' })
const withImage = summaryOf({ code: 'text', name: 'text', photo: 'image' })

describe('page names', () => {
  const paths = [pageFileOf('order', 'index', false), 'vue-build/src/pages/order/_ref/OrderList.vue', 'vue-build/src/pages/order/report/extra.vue']

  it('defaults to index until the table has a default page', () => {
    expect(defaultPageName('order', false, paths)).toBe('')
    expect(defaultPageName('customer', false, paths)).toBe('index')
  })

  it('accepts letters and digits that start with a lower case letter', () => {
    expect(pageNameError('order', 'gallery2', false, paths)).toBeNull()
    expect(pageNameError('order', 'byMonth', false, paths)).toBeNull()
    for (const name of ['', 'Gallery', '2nd', 'a-b', '_ref', '[id]', '../x', 'a/b']) {
      expect(pageNameError('order', name, false, paths)).not.toBeNull()
    }
  })

  it('rejects an existing file or folder', () => {
    expect(pageNameError('order', 'index', false, paths)).toContain('已有檔案')
    expect(pageNameError('order', 'report', false, paths)).toContain('已有資料夾')
    expect(pageNameError('customer', 'index', false, paths)).toBeNull()
  })
})

describe('referenced screen names', () => {
  const paths = ['vue-build/src/pages/order/_ref/OrderList.vue', 'vue-build/src/pages/order/report/extra.vue']

  it('puts the file in _ref/', () => {
    expect(pageFileOf('order', 'OrderList', true)).toBe('vue-build/src/pages/order/_ref/OrderList.vue')
  })

  it('defaults to the table name with List until the file exists', () => {
    expect(defaultPageName('order', true, paths)).toBe('')
    expect(defaultPageName('customer', true, paths)).toBe('CustomerList')
  })

  it('accepts letters and digits that start with an upper case letter', () => {
    expect(pageNameError('order', 'OrderCards', true, paths)).toBeNull()
    expect(pageNameError('order', 'Report', true, paths)).toBeNull()
    for (const name of ['', 'orderList', '2nd', 'A-b', '../X', 'A/b']) {
      expect(pageNameError('order', name, true, paths)).not.toBeNull()
    }
  })

  it('rejects an existing file', () => {
    expect(pageNameError('order', 'OrderList', true, paths)).toContain('已有檔案')
  })
})

describe('view positions', () => {
  const ids = (layout: keyof typeof LIST_LAYOUTS, summary: TableSummary) => positionsOf(layout, summary).map(position => position.id)

  it('has image positions only when the table has an image column', () => {
    expect(ids('list', plain)).toEqual(['title', 'subtitle', 'summary', 'aside'])
    expect(ids('list', withImage)).toEqual(['title', 'subtitle', 'summary', 'aside', 'image'])
    expect(ids('card', plain)).not.toContain('body.image')
    expect(ids('card', withImage)).toContain('body.image')
  })

  it('offers image columns for image positions and other columns for the rest', () => {
    const title = LIST_LAYOUTS.list.positions[0]
    const image = LIST_LAYOUTS.list.positions.at(-1)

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
      expect(positionOptions(LIST_LAYOUTS.list.positions[0]!, summary).map(option => option.key)).toEqual(['code', '$label'])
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
