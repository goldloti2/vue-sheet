import type { TableSummary } from '../shared/api'
import type { TabOrigin } from '../shared/pageFiles'
import type { PageFormSource } from '../src/composables/usePageForm'
import { describe, expect, it } from 'vitest'
import { reactive, shallowRef } from 'vue'
import { defaultChart } from '../shared/chartPages'
import { detailPageFileOf, pageFileOf } from '../shared/pageFiles'
import { useNewPageForms } from '../src/composables/useNewPageForms'
import { NO_TABLE, usePageForm } from '../src/composables/usePageForm'

function summaryOf (label: string, columns: TableSummary['columns']): TableSummary {
  return { label, variable: `${label}Schema`, virtual: false, idColumn: null, labelColumn: 'name', searchable: null, columns }
}

function column (key: string, type: string, refTable: string | null = null): TableSummary['columns'][number] {
  return { key, label: null, type, virtual: false, header: null, refTable, options: null }
}

// 明細與備註指向訂單。extra 為明細的其他欄位
function sourceOf (paths: string[] = [], extra: TableSummary['columns'] = []): PageFormSource {
  return reactive({
    paths,
    tableOrder: ['order', 'line', 'note'],
    tables: {
      order: summaryOf('訂單', [column('name', 'text')]),
      line: summaryOf('明細', [column('name', 'text'), column('order', 'ref', 'order'), ...extra]),
      note: summaryOf('備註', [column('name', 'text'), column('order', 'ref', 'order')]),
    },
  })
}

const LINE = pageFileOf('order', 'line', 'row')

describe('the two steps of a page', () => {
  it('checks the table, the name and the title on the first step', () => {
    const form = reactive(usePageForm(sourceOf()))
    expect(form.basicValid).toBe(false)

    form.selectTable('order')
    expect(form.basicValid).toBe(true)

    form.editName('2nd')
    expect(form.basicValid).toBe(false)
    form.editName('index')
    form.editTitle(' ')
    expect(form.basicValid).toBe(false)
  })

  it('checks the view on the second step', () => {
    const form = reactive(usePageForm(sourceOf()))
    form.selectTable('order')
    expect(form.contentValid).toBe(true)

    form.editView({})
    expect(form.contentValid).toBe(false)
    expect(form.basicValid).toBe(true)
    expect(form.valid).toBe(false)
  })
})

describe('tab pages', () => {
  const ORDER = pageFileOf('order', 'index', 'table')
  const DASHBOARD = 'vue-build/src/pages/dashboard/index.vue'
  const tab = (page: string | null, name: string) => ({ page, name, named: false })

  it('needs no table', () => {
    const form = reactive(usePageForm(sourceOf([ORDER, DASHBOARD])))
    form.selectTable(NO_TABLE)

    expect(form.tableChoice).toBe(NO_TABLE)
    expect(form.kind).toBe('tabs')
    expect(form.types.filter(item => !item.props.disabled).map(item => item.value)).toEqual(['tabs'])
    expect(form.directoryShown).toBe(true)
    expect(form.directory).toBe('')
    expect(form.name).toBe('')
    expect(form.title).toBe('')
    expect(form.basicValid).toBe(false)

    form.selectDirectory('report')
    expect(form.name).toBe('index')
    expect(form.nameHint).toBe('/report')
    form.editTitle('全部')
    expect(form.basicValid).toBe(true)
  })

  it('lists the folders of the tables before the other folders', () => {
    const form = reactive(usePageForm(sourceOf([ORDER, DASHBOARD])))
    form.selectTable('line')
    form.selectType('tabs')

    expect(form.directoryItems.map(item => item.value)).toEqual(['line', 'order', 'note', 'dashboard'])
    expect(form.directory).toBe('line')
    expect(form.name).toBe('tabs')
    expect(form.title).toBe('明細')
  })

  it('shows the folder for referenced screens only', () => {
    const form = reactive(usePageForm(sourceOf([ORDER, DASHBOARD])))
    form.selectTable('order')
    expect(form.directoryShown).toBe(false)

    form.selectReference(true)
    expect(form.directoryShown).toBe(true)
    expect(form.name).toBe('OrderList')

    form.selectDirectory('dashboard')
    expect(form.nameHint).toBe('dashboard/_ref/OrderList.vue')
    expect(form.requestOf()).toMatchObject({ kind: 'list', table: 'order', directory: 'dashboard', name: 'OrderList', reference: true })

    form.selectDirectory('Bad')
    expect(form.directoryMessage).not.toBeNull()
    expect(form.basicValid).toBe(false)
  })

  it('checks the tabs on the second step', () => {
    const form = reactive(usePageForm(sourceOf([ORDER])))
    form.selectTable(NO_TABLE)
    form.selectDirectory('report')
    form.editTitle('全部')
    expect(form.contentError).toContain('頁面')

    form.editTabs([tab(ORDER, '訂單'), tab('vue-build/src/pages/note/index.vue', '備註')])
    expect(form.valid).toBe(true)
    expect(form.requestOf()).toEqual({
      kind: 'tabs',
      directory: 'report',
      name: 'index',
      title: '全部',
      reference: false,
      source: { kind: 'pages', tabs: [{ page: ORDER, name: '訂單' }, { page: 'vue-build/src/pages/note/index.vue', name: '備註' }] },
    })
  })
})

describe('tabs by a column', () => {
  const STATUS = ['新', '舊', '完']
  const select = (key: string, options: string[] | null, virtual = false) => ({ ...column(key, 'select'), options, virtual })
  const columns = [select('status', STATUS), column('done', 'boolean'), select('focus', ['甲', '乙'], true), select('single', ['甲']), select('free', null), select('rows', ['甲', '乙'])]

  function tabsForm (table = 'line') {
    const form = reactive(usePageForm(sourceOf([], columns)))
    form.selectTable(table)
    form.selectType('tabs')
    return form
  }

  it('starts with the first column of the table', () => {
    const form = tabsForm()

    expect(form.tabSource).toBe('column')
    expect(form.tabTableItems.map(item => item.value)).toEqual(['line'])
    expect(form.tabColumnItems.map(item => [item.value, item.props.subtitle])).toEqual([
      ['status', 'status（select）'],
      ['done', 'done（boolean）'],
      ['focus', 'focus（select）'],
      ['rows', 'rows（select）'],
    ])
    expect(form.columnTabs).toEqual({ table: 'line', column: 'status', choices: STATUS.map(value => ({ value, checked: true })), names: ['是', '否'], list: null })
    expect(form.contentError).toBeNull()
    expect(form.requestOf()).toMatchObject({ source: { tabs: null } })
  })

  it('uses the existing pages for a table without columns for tabs', () => {
    const form = tabsForm('order')
    expect(form.tabSource).toBe('pages')
    expect(form.columnTabs.table).toBeNull()

    form.selectTable(NO_TABLE)
    expect(form.tabSource).toBe('pages')
    form.selectTabSource('column')
    expect(form.contentError).toContain('請選擇表')

    form.selectTabTable('line')
    expect(form.columnTabs.column).toBe('status')
    expect(form.contentError).toBeNull()
  })

  it('checks the custom options and the names of a boolean column', () => {
    const form = tabsForm()
    form.editColumnTabs({ choices: [{ value: '新', checked: true }, { value: '完', checked: true }, { value: '舊', checked: true }] })
    expect(form.requestOf()).toMatchObject({ source: { tabs: ['新', '完', '舊'] } })

    form.editColumnTabs({ choices: [{ value: '舊', checked: true }, { value: '新', checked: false }, { value: '完', checked: false }] })
    expect(form.contentError).toContain('至少')

    form.editColumnTabs({ choices: [{ value: '舊', checked: true }, { value: '新', checked: false }, { value: '完', checked: true }] })
    expect(form.contentError).toBeNull()
    expect(form.requestOf([], { directory: 'line', name: 'LineList', layout: 'list', view: {} })).toMatchObject({ source: { kind: 'column', table: 'line', column: 'status', tabs: ['舊', '完'] } })

    form.selectTabColumn('done')
    form.editColumnTabs({ names: ['完成', ' 完成'] })
    expect(form.contentError).toContain('不可相同')
    form.editColumnTabs({ names: ['完成', ''] })
    expect(form.contentError).toContain('是與否')
    form.editColumnTabs({ names: ['完成', '未完成'] })
    expect(form.contentError).toBeNull()
  })

  it('cannot add a list for a column with a name of the list', () => {
    const form = tabsForm()
    form.selectTabColumn('rows')
    expect(form.contentError).toContain('新的列表中已有 rows')

    form.editColumnTabs({ list: 'vue-build/src/pages/line/_ref/RowsList.vue' })
    expect(form.contentError).toBeNull()
    expect(form.requestOf()).toMatchObject({ source: { kind: 'column', column: 'rows', tabs: null, list: 'vue-build/src/pages/line/_ref/RowsList.vue' } })
  })

  it('goes back to the defaults when the column changes', () => {
    const form = tabsForm()
    form.editColumnTabs({ choices: [], list: 'vue-build/src/pages/line/_ref/LineList.vue' })
    form.selectTabColumn('focus')

    expect(form.columnTabs).toMatchObject({ column: 'focus', choices: [{ value: '甲', checked: true }, { value: '乙', checked: true }], list: null })
  })
})

describe('chart pages', () => {
  function chartForm (paths: string[] = []) {
    const source = sourceOf(paths, [column('qty', 'number')])
    const form = reactive(usePageForm(source))
    form.selectTable('line')
    form.selectType('chart')
    return { form, summary: source.tables.line! }
  }

  it('starts with the default chart of the table', () => {
    const { form, summary } = chartForm()

    expect(form.kind).toBe('chart')
    expect(form.name).toBe('chart')
    expect(form.title).toBe('明細')
    expect(form.showSketch).toBe(false)
    expect(form.valid).toBe(true)
    expect(form.requestOf()).toEqual({ table: 'line', name: 'chart', kind: 'chart', reference: false, directory: 'line', title: '明細', chart: defaultChart(summary) })
  })

  it('names a referenced chart after the table', () => {
    const { form } = chartForm([pageFileOf('line', 'chart', 'table')])
    expect(form.name).toBe('')

    form.selectReference(true)
    expect(form.name).toBe('LineChart')
    expect(form.requestOf()).toMatchObject({ kind: 'chart', reference: true, title: '' })
  })

  it('goes back to the list with the default view', () => {
    const { form } = chartForm()
    form.selectType('list')

    expect(form.name).toBe('index')
    expect(form.view).toEqual({ title: 'name' })
  })

  it('cannot be an expanded page', () => {
    const form = reactive(usePageForm(sourceOf()))
    form.selectTable('order')
    form.selectExpanded(true)

    expect(form.types.find(item => item.value === 'chart')?.props.disabled).toBe(true)
  })

  it('is not valid without a column that can group', () => {
    const form = reactive(usePageForm(sourceOf()))
    form.selectTable('order')
    form.selectType('chart')

    expect(form.chart?.group).toBeNull()
    expect(form.basicValid).toBe(true)
    expect(form.contentValid).toBe(false)
  })

  it('goes back to the default chart when the table changes', () => {
    const { form, summary } = chartForm()
    form.editChart({ ...form.chart!, type: 'line' })
    form.selectTable('line')

    expect(form.chart).toEqual(defaultChart(summary))
  })
})

describe('usePageForm', () => {
  it('starts with the defaults of the table', () => {
    const form = reactive(usePageForm(sourceOf()))
    form.selectTable('order')

    expect(form.name).toBe('index')
    expect(form.title).toBe('訂單')
    expect(form.view).toEqual({ title: 'name' })
    expect(form.requestOf()).toEqual({ table: 'order', name: 'index', kind: 'list', reference: false, directory: 'order', title: '訂單', layout: 'list', view: { title: 'name' } })
  })

  it('changes the name and the title for a detail page and keeps an edited title', () => {
    const form = reactive(usePageForm(sourceOf([pageFileOf('order', 'index', 'table')])))
    form.selectTable('order')
    expect(form.name).toBe('')

    form.selectType('header')
    expect(form.kind).toBe('detail')
    expect(form.name).toBe('index')
    expect(form.title).toBe('訂單詳細')

    form.editTitle('自訂')
    form.selectType('list')
    expect(form.title).toBe('自訂')
  })

  it('keeps a typed name when the other options change', () => {
    const form = reactive(usePageForm(sourceOf([detailPageFileOf('order')])))
    form.selectTable('order')
    form.editName('report')

    form.selectType('chart')
    form.selectReference(true)
    form.selectDirectory('line')
    form.selectTable('note')
    form.selectReference(false)
    form.selectTable('order')
    form.selectType('list')
    form.selectExpanded(true)
    form.selectRelation('note.order')
    expect(form.name).toBe('report')

    form.editName('')
    form.selectRelation('line.order')
    expect(form.name).toBe('line')
  })

  it('uses the child table for an expanded page', () => {
    const form = reactive(usePageForm(sourceOf([detailPageFileOf('order')])))
    form.selectTable('order')
    form.selectExpanded(true)

    expect(form.kind).toBe('child')
    expect(form.name).toBe('line')
    expect(form.title).toBe('明細')
    expect(form.requestOf()).toEqual({ table: 'order', name: 'line', kind: 'child', child: 'line', ref: 'order', title: '明細', layout: 'list', view: { title: 'name' }, insert: true })
  })

  it('turns off the expanded page for a table without child tables', () => {
    const form = reactive(usePageForm(sourceOf()))
    form.selectTable('order')
    form.selectExpanded(true)
    form.selectTable('note')

    expect(form.expanded).toBe(false)
    expect(form.relations).toEqual([])
  })

  it('does not check the name while paused', () => {
    const paused = shallowRef(false)
    const form = reactive(usePageForm(sourceOf([pageFileOf('order', 'index', 'table')]), { paused: () => paused.value }))
    form.selectTable('order')
    form.editName('index')
    expect(form.nameError).not.toBeNull()

    paused.value = true
    expect(form.valid).toBe(true)
  })
})

describe('child blocks of a detail page', () => {
  function detailForm (source: PageFormSource) {
    const form = reactive(usePageForm(source))
    form.selectTable('order')
    form.selectType('header')
    return form
  }

  it('lists every relation to the table and marks the existing expanded pages', () => {
    const form = detailForm(sourceOf([LINE]))

    expect(form.blockItems.map(item => [item.key, item.existing])).toEqual([['line.order', true], ['note.order', false]])
  })

  it('has no blocks for other kinds of pages', () => {
    const form = reactive(usePageForm(sourceOf()))
    form.selectTable('order')

    expect(form.blockItems).toEqual([])
  })

  it('clears the blocks when the table or the type changes', () => {
    const form = detailForm(sourceOf())
    form.selectBlock('line.order', true)
    form.selectType('list')
    form.selectType('header')
    expect(form.blockItems.some(item => item.checked)).toBe(false)

    form.selectBlock('line.order', true)
    form.selectTable('order')
    expect(form.blockItems.some(item => item.checked)).toBe(false)
  })
})

describe('useNewPageForms', () => {
  function formsOf (source: PageFormSource, paused = shallowRef(false)) {
    const forms = useNewPageForms(source, { paused: () => paused.value })
    forms.reset()
    forms.main.selectTable('order')
    forms.main.selectType('header')
    return forms
  }

  it('adds a page for each new expanded page', () => {
    const forms = formsOf(sourceOf([LINE]))
    forms.main.selectBlock('line.order', true)
    expect(forms.pages.value).toHaveLength(1)

    forms.main.selectBlock('note.order', true)
    const page = forms.pages.value[1]!

    expect(forms.pages.value).toHaveLength(2)
    expect(page.fixed).toBe(true)
    expect([page.table, page.kind, page.name, page.title]).toEqual(['order', 'child', 'note', '備註'])
  })

  it('has two steps for each page', () => {
    const forms = formsOf(sourceOf())
    expect(forms.steps.value).toHaveLength(2)

    forms.main.selectBlock('line.order', true)
    forms.main.selectBlock('note.order', true)
    expect(forms.steps.value.map(step => [step.form.name, step.part])).toEqual([
      ['index', 'basic'],
      ['index', 'content'],
      ['line', 'basic'],
      ['line', 'content'],
      ['note', 'basic'],
      ['note', 'content'],
    ])

    forms.main.selectBlock('line.order', false)
    forms.main.selectBlock('note.order', false)
    expect(forms.steps.value).toHaveLength(2)
  })

  it('moves between the steps', () => {
    const forms = formsOf(sourceOf())
    forms.main.selectBlock('line.order', true)
    expect(forms.last.value).toBe(false)

    forms.next()
    expect(forms.current.value).toEqual({ form: forms.main, part: 'content' })

    forms.next()
    expect([forms.current.value.form.name, forms.current.value.part]).toEqual(['line', 'basic'])

    forms.next()
    expect(forms.current.value.part).toBe('content')
    expect(forms.last.value).toBe(true)

    forms.back()
    forms.back()
    forms.back()
    expect(forms.current.value).toEqual({ form: forms.main, part: 'basic' })
  })

  it('stays on a step that is not complete', () => {
    const forms = formsOf(sourceOf())
    forms.main.editName('')
    expect(forms.currentValid.value).toBe(false)

    forms.next()
    expect(forms.step.value).toBe(0)
  })

  it('keeps the content of a page that stays checked', () => {
    const forms = formsOf(sourceOf())
    forms.main.selectBlock('note.order', true)
    forms.pages.value[1]!.editTitle('附註')
    forms.main.selectBlock('line.order', true)

    expect(forms.pages.value.map(page => page.title)).toEqual(['訂單詳細', '明細', '附註'])

    forms.main.selectBlock('note.order', false)
    forms.main.selectBlock('note.order', true)
    expect(forms.pages.value[2]!.title).toBe('備註')
  })

  it('leaves out a name that an earlier page uses', () => {
    const forms = formsOf(sourceOf([], [column('source', 'ref', 'order')]))
    forms.main.selectBlock('line.order', true)
    forms.main.selectBlock('line.source', true)
    const [, first, second] = forms.pages.value

    expect(first!.name).toBe('line')
    expect(second!.name).toBe('')
    second!.editName('line')
    expect(second!.nameError).toContain('已使用此檔名')
  })

  it('writes the blocks in the order of the relations', () => {
    const forms = formsOf(sourceOf([LINE]))
    forms.main.selectBlock('note.order', true)
    forms.main.selectBlock('line.order', true)

    expect(forms.requestOf()).toEqual({
      kind: 'detail',
      table: 'order',
      name: 'index',
      title: '訂單詳細',
      header: { title: 'name' },
      children: [
        { child: 'line', ref: 'order', name: 'line', title: '明細', page: null },
        { child: 'note', ref: 'order', name: 'note', title: '備註', page: { layout: 'list', view: { title: 'name' } } },
      ],
    })
  })

  it('adds the two steps of a new list for tabs by a column', () => {
    const forms = useNewPageForms(sourceOf([], [{ ...column('status', 'select'), options: ['新', '舊'] }]), { paused: () => false })
    forms.reset()
    forms.main.selectTable('line')
    forms.main.selectType('tabs')
    const list = forms.pages.value[1]!

    expect(forms.steps.value).toHaveLength(4)
    expect([list.tabList, list.table, list.reference, list.directory, list.name, list.kind]).toEqual([true, 'line', true, 'line', 'LineList', 'list'])
    expect(list.types.filter(item => !item.props.disabled).map(item => item.value)).toEqual(['list', 'profile', 'gallery', 'card'])
    expect(forms.valid.value).toBe(true)
    expect(forms.requestOf()).toMatchObject({
      kind: 'tabs',
      directory: 'line',
      name: 'tabs',
      source: { kind: 'column', table: 'line', column: 'status', tabs: null, list: { directory: 'line', name: 'LineList', layout: 'list', view: { title: 'name' } } },
    })

    forms.main.editColumnTabs({ list: 'vue-build/src/pages/line/_ref/StatusList.vue' })
    expect(forms.steps.value).toHaveLength(2)
    forms.main.editColumnTabs({ list: null })
    expect(forms.pages.value[1]).toBe(list)
  })

  it('leaves out the file of the tab page for the new list', () => {
    const forms = useNewPageForms(sourceOf([], [{ ...column('status', 'select'), options: ['新', '舊'] }]), { paused: () => false })
    forms.reset()
    forms.main.selectTable('line')
    forms.main.selectType('tabs')
    forms.main.selectReference(true)
    forms.main.editName('LineList')

    expect(forms.pages.value[1]!.nameError).toContain('已使用此檔名')
  })

  describe('a tab page for a list page', () => {
    const ORIGIN = pageFileOf('line', 'index', 'table')
    const origin: TabOrigin = { path: ORIGIN, table: 'line', directory: 'line', name: 'index', title: '全部明細', layout: 'profile', names: ['rows', 'status'], importers: [] }
    const columns = [{ ...column('status', 'select'), options: ['新', '舊'] }, { ...column('kind', 'select'), options: ['甲', '乙'] }]

    function originForms (paths: string[] = [ORIGIN]) {
      const forms = useNewPageForms(sourceOf(paths, columns), { paused: () => false })
      forms.reset(origin)
      return forms
    }

    it('fixes the table, the type and the source of the tabs', () => {
      const { main, steps, pages } = originForms()

      expect([main.origin, main.table, main.kind, main.directory, main.name, main.title, main.tabSource]).toEqual([origin, 'line', 'tabs', 'line', 'indexTabs', '全部明細', 'column'])
      expect(main.nameHint).toBe('/line/indexTabs')
      expect(steps.value.map(step => step.part)).toEqual(['basic', 'content', 'basic'])
      expect([pages.value[1]!.copied, pages.value[1]!.type, pages.value[1]!.name, pages.value[1]!.typeShown]).toEqual([true, 'profile', 'LineList', true])
    })

    it('replaces the original page with the same file', () => {
      const { main } = originForms()
      main.editName('index')

      expect(main.replacing).toBe(true)
      expect(main.nameError).toBeNull()
      expect(main.nameHint).toBe('/line（取代原頁）')
    })

    it('rejects a column with a name of the original page', () => {
      const { main } = originForms()
      expect(main.contentError).toContain('原頁已有 status')

      main.selectTabColumn('kind')
      expect(main.contentError).toBeNull()
    })

    it('copies the original page for the list', () => {
      const forms = originForms()
      forms.main.selectTabColumn('kind')

      expect(forms.valid.value).toBe(true)
      expect(forms.requestOf()).toMatchObject({
        kind: 'tabs',
        directory: 'line',
        name: 'indexTabs',
        title: '全部明細',
        source: { kind: 'column', table: 'line', column: 'kind', tabs: null, list: { directory: 'line', name: 'LineList', from: ORIGIN } },
      })
    })

    it('hides the type of a list without a layout', () => {
      const forms = useNewPageForms(sourceOf([ORIGIN], columns), { paused: () => false })
      forms.reset({ ...origin, layout: null })

      expect(forms.pages.value[1]!.typeShown).toBe(false)
    })

    it('goes back to a new page after the next reset', () => {
      const forms = originForms()
      forms.reset()

      expect([forms.main.origin, forms.main.table, forms.pages.value.length]).toEqual([null, null, 1])
    })
  })

  it('keeps the pages while paused', () => {
    const paused = shallowRef(false)
    const source = reactive({ ...sourceOf(), paths: [] as string[] })
    const forms = formsOf(source, paused)
    forms.main.selectBlock('line.order', true)
    paused.value = true
    source.paths.push(LINE)

    expect(forms.pages.value).toHaveLength(2)
  })
})
