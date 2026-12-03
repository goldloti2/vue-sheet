import type { TableSummary } from '../../shared/api'
import type { ChartSpec } from '../../shared/chartPages'
import type { ChildBlockRequest, ChildRelation, CopiedListRequest, ListLayout, NewPageRequest, PageFolder, PageKind, TabListRequest, TabOrigin, TabsSource, ViewLayout, ViewSelection } from '../../shared/pageFiles'
import type { TabInput } from '../../shared/tabPages'
import type { UnwrapNestedRefs } from 'vue'
import { computed, shallowRef } from 'vue'
import { chartError, defaultChart } from '../../shared/chartPages'
import { routeOfPage } from '../../shared/navigationForm'
import {
  changeLayout,
  childPageNameError,
  childRelationsOf,
  defaultChildPageName,
  defaultPageName,
  defaultPageTitle,
  defaultView,
  detailPageFileOf,
  directoryError,
  pageFileOf,
  pageNameError,
  standaloneDirectories,
  VIEW_LAYOUTS,
  viewError,
} from '../../shared/pageFiles'
import { BOOLEAN_TAB_NAMES, columnTabsError, MIN_TABS, originNameError, tabColumnsOf, tabsError } from '../../shared/tabPages'

/** 頁面的表單讀取的專案狀態，通常為檔案的 store */
export interface PageFormSource {
  readonly paths: readonly string[]
  readonly tables: Readonly<Record<string, TableSummary>>
  readonly tableOrder: readonly string[]
}

export interface PageFormOptions {
  /** 為 true 時不檢查檔名，例如建立中：新頁面寫入後，檔案已在 paths 中 */
  paused?: () => boolean
  /** 固定為這張表的這條關聯的展開頁，不可修改表、展開頁與子表 */
  fixed?: { table: string, relation: ChildRelation }
  /** 固定為這張表的頁籤用列表：引用畫面的列表，不可修改表、引用畫面與展開頁。有 origin 時複製原頁，類型固定為原頁的版面，沒有示意圖 */
  tabList?: { table: string, origin?: TabOrigin }
  /** 同一次新增中其他頁面的檔案 */
  takenFiles?: () => readonly string[]
}

/** 詳細頁的子表區塊的一項 */
export interface ChildBlockItem {
  key: string
  relation: ChildRelation
  checked: boolean
  /** [id]/子表.vue 已存在，使用此檔，不新增展開頁 */
  existing: boolean
}

/** 類型的選單的值：列表與展開頁的版面、詳細頁（header）、圖表或頁籤頁 */
export type PageType = ViewLayout | 'chart' | 'tabs'

/** 頁籤頁的一個頁籤。named 為使用者修改過名稱，之後名稱不再跟隨所選的頁面 */
export interface TabRow extends TabInput {
  named: boolean
}

/** 頁籤的來源：依欄位的值，或現有的頁面 */
export type TabSource = 'column' | 'pages'

/** 依欄位分頁籤的設定 */
export interface ColumnTabsInput {
  table: string | null
  column: string | null
  /** select 的各選項，依頁籤的順序。勾選的選項為頁籤 */
  choices: readonly { value: string, checked: boolean }[]
  /** boolean 的是與否的頁籤名稱 */
  names: readonly [string, string]
  /** 現有的頁籤用列表的路徑。null 為新增列表 */
  list: string | null
}

/** 「表」的選單中「（不屬於任何表）」的值 */
export const NO_TABLE = '$none'

/** 一個頁面的兩頁：basic 為表、檔名與標題，content 為示意圖、圖表或頁籤 */
export type PagePart = 'basic' | 'content'

/** 以 reactive 包裝的表單，交給 PageFormFields */
export type PageForm = UnwrapNestedRefs<ReturnType<typeof usePageForm>>

/** 子表的選項的值 */
export function relationKey (item: ChildRelation): string {
  return `${item.child}.${item.ref}`
}

// 頁籤頁的預設：兩個空白的頁籤
function emptyTabs (): TabRow[] {
  return Array.from({ length: MIN_TABS }, () => ({ page: null, name: '', named: false }))
}

// 新增一個頁面的表單：所選的表、類型與各欄位，以及切換時的預設值
export function usePageForm (source: PageFormSource, options: PageFormOptions = {}) {
  const type = shallowRef<PageType>('list')
  // 是否為子表的展開頁
  const expanded = shallowRef(false)
  const table = shallowRef<string | null>(null)
  // 選擇了「（不屬於任何表）」，只能新增頁籤頁
  const standalone = shallowRef(false)
  // 引用畫面與頁籤頁所在的資料夾
  const directory = shallowRef('')
  const name = shallowRef('')
  // 使用者輸入的檔名在換其他選項時不變。檔名為空白時，換其他選項時改為預設值
  const nameEdited = shallowRef(false)
  const reference = shallowRef(false)
  const title = shallowRef('')
  // 使用者修改過標題之前，標題跟隨所選的表與類型
  const titleEdited = shallowRef(false)
  // 詳細頁是否有標頭
  const hasHeader = shallowRef(true)
  // 展開頁的子表，以及是否在詳細頁加入子表區塊
  const relation = shallowRef<ChildRelation | null>(null)
  const insert = shallowRef(true)
  // 示意圖的各位置：列表為所選的版面，詳細頁為標頭，展開頁為子表的版面
  const view = shallowRef<ViewSelection>({})
  // 詳細頁勾選的子表區塊（relationKey）
  const checkedBlocks = shallowRef<readonly string[]>([])
  // 圖表的設定。選取表之前為 null
  const chart = shallowRef<ChartSpec | null>(null)
  // 頁籤頁的各頁籤：依欄位的設定，或現有的頁面
  const tabSource = shallowRef<TabSource>('pages')
  const columnTabs = shallowRef<ColumnTabsInput>(columnTabsOf(null))
  const tabs = shallowRef<readonly TabRow[]>(emptyTabs())
  // 加入頁籤頁的原頁：表、類型與頁籤來源固定，頁籤用列表複製原頁
  const origin = shallowRef<TabOrigin | null>(null)

  // 固定的展開頁改為其預設值。value 為加入頁籤頁的原頁
  function reset (value: TabOrigin | null = null): void {
    origin.value = value
    type.value = 'list'
    expanded.value = false
    table.value = null
    standalone.value = false
    directory.value = ''
    name.value = ''
    nameEdited.value = false
    reference.value = false
    title.value = ''
    titleEdited.value = false
    hasHeader.value = true
    relation.value = null
    insert.value = true
    view.value = {}
    checkedBlocks.value = []
    chart.value = null
    tabSource.value = 'pages'
    columnTabs.value = columnTabsOf(null)
    tabs.value = emptyTabs()
    if (options.fixed) {
      table.value = options.fixed.table
      directory.value = options.fixed.table
      expanded.value = true
      relation.value = options.fixed.relation
      applyNameDefaults()
      resetView()
    }
    if (options.tabList) {
      table.value = options.tabList.table
      directory.value = options.tabList.table
      reference.value = true
      type.value = options.tabList.origin?.layout ?? 'list'
      applyNameDefaults()
      resetView()
    }
    if (value) {
      table.value = value.table
      directory.value = value.directory
      type.value = 'tabs'
      applyNameDefaults()
      tabSource.value = 'column'
      columnTabs.value = columnTabsOf(value.table)
    }
  }

  const tables = computed(() => [
    ...source.tableOrder.filter(key => source.tables[key]).map(key => ({
      value: key,
      title: source.tables[key]!.label ?? key,
      props: { subtitle: key },
    })),
    { value: NO_TABLE, title: '（不屬於任何表）', props: { subtitle: '只能新增頁籤頁' } },
  ])
  // 「表」的選單的值
  const tableChoice = computed(() => standalone.value ? NO_TABLE : table.value)
  // 已選擇表或「（不屬於任何表）」
  const chosen = computed(() => table.value !== null || standalone.value)
  const summary = computed(() => table.value === null ? null : source.tables[table.value] ?? null)

  // 指向所選的表的 ref 欄位。沒有時「展開頁」停用
  const relations = computed(() => table.value === null ? [] : childRelationsOf(table.value, source.tables, source.tableOrder))
  const relationItems = computed(() => relations.value.map(item => ({ value: relationKey(item), title: item.title })))
  // 展開頁與頁籤用列表沒有詳細頁、圖表與頁籤頁的類型。不屬於任何表時只有頁籤頁
  const NOT_EXPANDED: ReadonlySet<string> = new Set(['header', 'chart', 'tabs'])
  const tabList = options.tabList !== undefined
  // 複製原頁的頁籤用列表。類型固定，讀不到原頁的版面時不顯示類型
  const copied = options.tabList?.origin !== undefined
  const typeShown = !copied || options.tabList!.origin!.layout !== null
  const types = computed(() => [...Object.entries(VIEW_LAYOUTS).map(([value, { title }]) => ({ value, title })), { value: 'chart', title: 'chart' }, { value: 'tabs', title: 'tabs' }]
    .map(item => ({
      ...item,
      props: { disabled: standalone.value ? item.value !== 'tabs' : (expanded.value || tabList) && NOT_EXPANDED.has(item.value) },
    })))

  const kind = computed<PageKind>(() => {
    if (expanded.value) {
      return 'child'
    }
    if (type.value === 'header') {
      return 'detail'
    }
    return type.value === 'chart' || type.value === 'tabs' ? type.value : 'list'
  })
  const folder = computed<PageFolder>(() => {
    if (kind.value === 'detail' || kind.value === 'child') {
      return 'row'
    }
    return reference.value ? 'reference' : 'table'
  })
  // 引用畫面與頁籤頁可選擇資料夾，其他頁面位於表的資料夾
  const directoryShown = computed(() => kind.value === 'tabs' || (folder.value === 'reference' && kind.value !== 'detail'))
  // 新頁面所在的資料夾與檔案
  const pageDirectory = computed(() => directoryShown.value ? directory.value : table.value ?? '')
  const file = computed(() => pageFileOf(pageDirectory.value, name.value, folder.value))
  // 頁籤頁的檔案為原頁，取代原頁
  const replacing = computed(() => origin.value !== null && file.value === origin.value.path)
  // 資料夾的選單：所選的表、其他表，再為現有的獨立頁面的資料夾
  const directoryItems = computed(() => {
    const keys = source.tableOrder.filter(key => source.tables[key])
    const ordered = table.value === null ? keys : [table.value, ...keys.filter(key => key !== table.value)]
    return [
      ...ordered.map(key => ({ value: key, title: key, props: { subtitle: `表：${source.tables[key]?.label ?? key}` } })),
      ...standaloneDirectories(source.paths, keys).map(key => ({ value: key, title: key, props: { subtitle: '獨立頁面' } })),
    ]
  })
  // 示意圖的版面。圖表與頁籤頁沒有示意圖
  const viewLayout = computed<ViewLayout | null>(() => type.value === 'chart' || type.value === 'tabs' ? null : type.value)
  // 示意圖的欄位所屬的表。展開頁為子表
  const sketchSummary = computed(() => kind.value === 'child' ? (relation.value ? source.tables[relation.value.child] ?? null : null) : summary.value)
  const showSketch = computed(() => viewLayout.value !== null && (kind.value !== 'detail' || hasHeader.value))
  const hasDetail = computed(() => table.value !== null && source.paths.includes(detailPageFileOf(table.value)))
  const fixed = options.fixed !== undefined

  // 詳細頁的子表區塊：指向這張表的每條關聯一項，依 schemas 的順序
  const blockItems = computed<ChildBlockItem[]>(() => kind.value !== 'detail' || table.value === null
    ? []
    : relations.value.map(item => ({
        key: relationKey(item),
        relation: item,
        checked: checkedBlocks.value.includes(relationKey(item)),
        existing: source.paths.includes(pageFileOf(table.value!, item.child, 'row')),
      })))
  // 勾選且須新增展開頁的項目，各為之後的一頁
  const newBlocks = computed(() => blockItems.value.filter(item => item.checked && !item.existing))

  function selectBlock (key: string, value: boolean | null): void {
    checkedBlocks.value = value === true
      ? [...checkedBlocks.value.filter(item => item !== key), key]
      : checkedBlocks.value.filter(item => item !== key)
  }

  // 同一次新增中其他頁面已使用此檔名的檔案
  function taken (value: string): boolean {
    return options.takenFiles?.().includes(pageFileOf(pageDirectory.value, value, folder.value)) ?? false
  }

  // 檔名改為目前的資料夾與類型的預設值。引用畫面以表名為字首，不屬於任何表時以資料夾為字首。使用者輸入過的檔名不變
  function applyNameDefault (): void {
    if (nameEdited.value) {
      return
    }
    const dir = pageDirectory.value
    const base = table.value ?? dir
    const tableFolder = source.tables[dir] !== undefined
    // 加入頁籤頁時為原頁的檔名加 Tabs
    const originName = origin.value === null ? null : `${origin.value.name}Tabs`
    let value = ''
    if (dir !== '' && directoryError(dir, source.paths) === null) {
      value = originName === null
        ? defaultPageName(dir, folder.value, source.paths, kind.value === 'chart' || kind.value === 'tabs' ? kind.value : 'list', base, tableFolder)
        : (source.paths.includes(pageFileOf(dir, originName, folder.value)) ? '' : originName)
    }
    name.value = taken(value) ? '' : value
  }

  // 未輸入過的檔名與未修改過的標題改為目前的表與類型的預設值。展開頁以子表為準，已用於其他頁面的檔名不作為預設值
  function applyNameDefaults (): void {
    const key = table.value
    if (kind.value === 'child' && key !== null) {
      const child = relation.value?.child
      const value = child === undefined ? '' : defaultChildPageName(key, child, source.paths)
      if (!nameEdited.value) {
        name.value = taken(value) ? '' : value
      }
      if (!titleEdited.value) {
        title.value = child === undefined ? '' : defaultPageTitle('child', source.tables[child]?.label ?? child)
      }
      return
    }
    applyNameDefault()
    if (!titleEdited.value) {
      title.value = origin.value?.title ?? (key === null ? '' : defaultPageTitle(kind.value, summary.value?.label ?? key))
    }
  }

  // 依欄位分頁籤可選的表：有可選的欄位的表，依 schemas 的順序
  const tabTableKeys = computed(() => source.tableOrder.filter(key => source.tables[key] && tabColumnsOf(source.tables[key]).length > 0))
  const tabTableItems = computed(() => tabTableKeys.value.map(key => ({ value: key, title: source.tables[key]!.label ?? key, props: { subtitle: key } })))
  const tabColumns = computed(() => {
    const summary = columnTabs.value.table === null ? undefined : source.tables[columnTabs.value.table]
    return summary ? tabColumnsOf(summary) : []
  })
  const tabColumnItems = computed(() => tabColumns.value.map(column => ({
    value: column.key,
    title: column.label ?? column.key,
    props: { subtitle: `${column.key}（${column.type}）` },
  })))
  const tabColumn = computed(() => tabColumns.value.find(column => column.key === columnTabs.value.column))
  // 送出的頁籤：boolean 為是與否的名稱。select 為勾選的選項，全部勾選且依 schema 的順序時為 null（全部的選項）
  const columnTabValues = computed<string[] | null>(() => {
    const { choices, names } = columnTabs.value
    if (tabColumn.value?.type === 'boolean') {
      return [...names]
    }
    const checked = choices.filter(choice => choice.checked).map(choice => choice.value)
    const options = tabColumn.value?.options ?? []
    return checked.length === options.length && checked.every((value, index) => value === options[index]) ? null : checked
  })

  // 依欄位分頁籤的預設值：表的第一個可選的欄位，全部勾選，新增列表
  function columnTabsOf (key: string | null, columnKey: string | null = null): ColumnTabsInput {
    const summary = key === null ? undefined : source.tables[key]
    const columns = summary ? tabColumnsOf(summary) : []
    const column = columns.find(item => item.key === columnKey) ?? columns[0]
    return {
      table: summary ? key : null,
      column: column?.key ?? null,
      choices: (column?.options ?? []).map(value => ({ value, checked: true })),
      names: [...BOOLEAN_TAB_NAMES],
      list: null,
    }
  }

  // 頁籤的來源與欄位的設定改為所選的表的預設值。表沒有可選的欄位時為現有的頁面
  function resetTabs (): void {
    const key = table.value !== null && tabTableKeys.value.includes(table.value) ? table.value : null
    tabSource.value = key === null ? 'pages' : 'column'
    columnTabs.value = columnTabsOf(key)
  }

  // 圖表沒有示意圖，換回其他類型時改為預設值
  function resetView (): void {
    view.value = sketchSummary.value && viewLayout.value ? defaultView(viewLayout.value, sketchSummary.value) : {}
  }

  // 換表時，資料夾、檔名、標題、各位置與圖表改為此表的預設值，並清除子表區塊的勾選。新的表沒有子表時，取消展開頁。不屬於任何表時只能新增頁籤頁
  function selectTable (key: string): void {
    checkedBlocks.value = []
    if (key === NO_TABLE) {
      standalone.value = true
      table.value = null
      directory.value = ''
      type.value = 'tabs'
      expanded.value = false
      relation.value = null
      chart.value = null
      resetTabs()
      applyNameDefaults()
      resetView()
      return
    }
    standalone.value = false
    table.value = key
    directory.value = key
    chart.value = source.tables[key] ? defaultChart(source.tables[key]) : null
    relation.value = relations.value[0] ?? null
    if (relation.value === null) {
      expanded.value = false
    }
    resetTabs()
    applyNameDefaults()
    resetView()
  }

  // 保留兩個類型都有的位置。種類改變時，檔名與標題也改為預設值，並清除子表區塊的勾選
  function selectType (value: PageType): void {
    const before = kind.value
    type.value = value
    if (!chosen.value) {
      return
    }
    if (kind.value !== before) {
      checkedBlocks.value = []
      applyNameDefaults()
    }
    if (sketchSummary.value && value !== 'chart' && value !== 'tabs') {
      view.value = changeLayout(view.value, value, sketchSummary.value)
    }
  }

  // 展開頁與其他頁面的欄位屬於不同的表，切換時檔名、標題與各位置改為預設值
  function selectExpanded (value: boolean | null): void {
    expanded.value = value === true
    if (table.value === null) {
      return
    }
    relation.value ??= relations.value[0] ?? null
    applyNameDefaults()
    resetView()
  }

  // 換子表時，檔名、標題與各位置改為此子表的預設值
  function selectRelation (value: string): void {
    relation.value = relations.value.find(item => relationKey(item) === value) ?? null
    if (table.value !== null) {
      applyNameDefaults()
    }
    resetView()
  }

  function editName (value: string): void {
    name.value = value
    nameEdited.value = value !== ''
  }

  function editView (value: ViewSelection): void {
    view.value = value
  }

  function editChart (value: ChartSpec): void {
    chart.value = value
  }

  function editTabs (value: readonly TabRow[]): void {
    tabs.value = value
  }

  function selectTabSource (value: TabSource | null): void {
    tabSource.value = value ?? 'pages'
  }

  // 換表時，欄位、頁籤與列表改為新表的預設值
  function selectTabTable (key: string | null): void {
    columnTabs.value = columnTabsOf(key)
  }

  // 換欄位時，頁籤與列表改為預設值
  function selectTabColumn (key: string | null): void {
    columnTabs.value = columnTabsOf(columnTabs.value.table, key)
  }

  function editColumnTabs (patch: Partial<Pick<ColumnTabsInput, 'choices' | 'names' | 'list'>>): void {
    columnTabs.value = { ...columnTabs.value, ...patch }
  }

  // 換資料夾時，檔名改為預設值
  function selectDirectory (value: string | null): void {
    directory.value = value?.trim() ?? ''
    applyNameDefault()
  }

  function editTitle (value: string): void {
    title.value = value
    titleEdited.value = true
  }

  // 切換時檔名改為該情況的預設值
  function selectReference (value: boolean | null): void {
    reference.value = value === true
    if (chosen.value) {
      applyNameDefault()
    }
  }

  function selectHeader (value: boolean | null): void {
    hasHeader.value = value === true
  }

  function selectInsert (value: boolean | null): void {
    insert.value = value === true
  }

  // 輸入中的資料夾為空白時不顯示錯誤，第一頁的「下一頁」停用
  const directoryProblem = computed(() => directoryShown.value && !options.paused?.() ? directoryError(directory.value, source.paths) : null)
  const directoryMessage = computed(() => directory.value === '' ? null : directoryProblem.value)
  const nameError = computed(() => {
    if (!chosen.value || name.value === '' || directoryProblem.value !== null || options.paused?.()) {
      return null
    }
    if (taken(name.value)) {
      return '同一次新增中的其他頁面已使用此檔名。'
    }
    if (replacing.value) {
      return null
    }
    return kind.value === 'child'
      ? childPageNameError(table.value!, name.value, source.paths)
      : pageNameError(pageDirectory.value, name.value, folder.value, source.paths)
  })
  // 沒有錯誤時，於檔名下方顯示網址。引用畫面沒有網址，改為顯示路徑
  const nameHint = computed(() => {
    if (!chosen.value || name.value === '' || directoryProblem.value !== null || nameError.value !== null) {
      return ''
    }
    if (folder.value === 'row') {
      return `/${table.value}/:id${name.value === 'index' ? '' : `/${name.value}`}`
    }
    if (reference.value) {
      return `${pageDirectory.value}/_ref/${name.value}.vue`
    }
    const route = routeOfPage(pageFileOf(pageDirectory.value, name.value, 'table')) ?? ''
    return replacing.value ? `${route}（取代原頁）` : route
  })
  // 第一頁：表、子表、資料夾、檔名與標題
  const basicValid = computed(() => chosen.value
    && (kind.value === 'tabs' || (summary.value !== null && sketchSummary.value !== null))
    && directoryProblem.value === null
    && name.value !== ''
    && nameError.value === null
    && (folder.value === 'reference' || title.value.trim() !== ''))
  // 第二頁的問題：頁籤，或示意圖的各位置與圖表
  const contentError = computed(() => {
    if (copied) {
      return null
    }
    if (kind.value === 'tabs') {
      if (tabSource.value === 'pages') {
        return tabsError(tabs.value)
      }
      const key = columnTabs.value.column
      return columnTabsError(tabColumn.value, columnTabValues.value, columnTabs.value.list === null && origin.value === null)
        ?? (origin.value !== null && key !== null ? originNameError(key, origin.value.names) : null)
    }
    if (sketchSummary.value === null) {
      return '請選擇表。'
    }
    if (showSketch.value && viewLayout.value !== null) {
      return viewError(viewLayout.value, view.value, sketchSummary.value)
    }
    return kind.value === 'chart' ? (chart.value === null ? '請選擇表。' : chartError(chart.value, sketchSummary.value)) : null
  })
  // 第二頁：示意圖的各位置、圖表或頁籤
  const contentValid = computed(() => contentError.value === null)
  const valid = computed(() => basicValid.value && contentValid.value)

  // 頁籤頁的頁籤。list 為新增或複製原頁的頁籤用列表
  function tabsSourceOf (list: TabListRequest | CopiedListRequest | null): TabsSource {
    if (tabSource.value === 'pages') {
      return { kind: 'pages', tabs: tabs.value.map(tab => ({ page: tab.page!, name: tab.name.trim() })) }
    }
    const { table: key, column, list: path } = columnTabs.value
    return { kind: 'column', table: key!, column: column!, tabs: columnTabValues.value, list: path ?? list! }
  }

  /** 送出的請求。須先選擇表或「（不屬於任何表）」。children 為詳細頁的子表區塊，list 為新增或複製原頁的頁籤用列表 */
  function requestOf (children: ChildBlockRequest[] = [], list: TabListRequest | CopiedListRequest | null = null): NewPageRequest {
    const value = type.value
    if (value === 'tabs') {
      return {
        kind: 'tabs',
        directory: pageDirectory.value,
        name: name.value,
        title: reference.value ? '' : title.value.trim(),
        reference: reference.value,
        source: tabsSourceOf(list),
      }
    }
    const base = { table: table.value!, name: name.value }
    if (value === 'header') {
      return { ...base, kind: 'detail', title: title.value.trim(), header: hasHeader.value ? view.value : null, children }
    }
    if (value === 'chart') {
      return { ...base, kind: 'chart', reference: reference.value, directory: pageDirectory.value, title: reference.value ? '' : title.value.trim(), chart: chart.value! }
    }
    if (expanded.value) {
      const { child, ref } = relation.value!
      return { ...base, kind: 'child', child, ref, title: title.value.trim(), layout: value, view: view.value, insert: insert.value && hasDetail.value }
    }
    return {
      ...base,
      kind: 'list',
      reference: reference.value,
      directory: pageDirectory.value,
      title: reference.value ? '' : title.value.trim(),
      layout: value,
      view: view.value,
    }
  }

  /** 展開頁作為新的詳細頁的子表區塊。須為展開頁 */
  function blockOf (): ChildBlockRequest {
    const { child, ref } = relation.value!
    return { child, ref, name: name.value, title: title.value.trim(), page: { layout: type.value as ListLayout, view: view.value } }
  }

  /** 作為新的頁籤用列表，或複製原頁的列表。須為頁籤用列表的表單 */
  function tabListOf (): TabListRequest | CopiedListRequest {
    if (copied) {
      return { directory: pageDirectory.value, name: name.value, from: options.tabList!.origin!.path }
    }
    return { directory: pageDirectory.value, name: name.value, layout: type.value as ListLayout, view: view.value }
  }

  return {
    type,
    expanded,
    table,
    standalone,
    directory,
    name,
    reference,
    title,
    hasHeader,
    relation,
    insert,
    view,
    chart,
    tabSource,
    columnTabs,
    tabs,
    origin,
    viewLayout,
    tables,
    tableChoice,
    chosen,
    summary,
    relations,
    relationItems,
    types,
    kind,
    folder,
    directoryShown,
    pageDirectory,
    file,
    replacing,
    directoryItems,
    directoryMessage,
    sketchSummary,
    showSketch,
    hasDetail,
    fixed,
    tabList,
    copied,
    typeShown,
    tabTableItems,
    tabColumnItems,
    tabColumn,
    blockItems,
    newBlocks,
    nameError,
    nameHint,
    basicValid,
    contentError,
    contentValid,
    valid,
    reset,
    selectBlock,
    selectTable,
    selectType,
    selectExpanded,
    selectRelation,
    editName,
    editView,
    editChart,
    editTabs,
    selectTabSource,
    selectTabTable,
    selectTabColumn,
    editColumnTabs,
    selectDirectory,
    editTitle,
    selectReference,
    selectHeader,
    selectInsert,
    requestOf,
    blockOf,
    tabListOf,
  }
}
