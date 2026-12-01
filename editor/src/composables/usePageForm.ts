import type { TableSummary } from '../../shared/api'
import type { ChartSpec } from '../../shared/chartPages'
import type { ChildBlockRequest, ChildRelation, ListLayout, NewPageRequest, PageFolder, PageKind, ViewLayout, ViewSelection } from '../../shared/pageFiles'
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
  pageFileOf,
  pageNameError,
  VIEW_LAYOUTS,
  viewError,
} from '../../shared/pageFiles'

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
  /** 同一次新增中其他頁面已使用的檔名 */
  takenNames?: () => readonly string[]
}

/** 詳細頁的子表區塊的一項 */
export interface ChildBlockItem {
  key: string
  relation: ChildRelation
  checked: boolean
  /** [id]/子表.vue 已存在，使用此檔，不新增展開頁 */
  existing: boolean
}

/** 類型的選單的值：列表與展開頁的版面、詳細頁（header），或圖表 */
export type PageType = ViewLayout | 'chart'

/** 一個頁面的兩頁：basic 為表、檔名與標題，content 為示意圖或圖表 */
export type PagePart = 'basic' | 'content'

/** 以 reactive 包裝的表單，交給 PageFormFields */
export type PageForm = UnwrapNestedRefs<ReturnType<typeof usePageForm>>

/** 子表的選項的值 */
export function relationKey (item: ChildRelation): string {
  return `${item.child}.${item.ref}`
}

// 新增一個頁面的表單：所選的表、類型與各欄位，以及切換時的預設值
export function usePageForm (source: PageFormSource, options: PageFormOptions = {}) {
  const type = shallowRef<PageType>('list')
  // 是否為子表的展開頁
  const expanded = shallowRef(false)
  const table = shallowRef<string | null>(null)
  const name = shallowRef('')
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

  // 固定的展開頁改為其預設值
  function reset (): void {
    type.value = 'list'
    expanded.value = false
    table.value = null
    name.value = ''
    reference.value = false
    title.value = ''
    titleEdited.value = false
    hasHeader.value = true
    relation.value = null
    insert.value = true
    view.value = {}
    checkedBlocks.value = []
    chart.value = null
    if (options.fixed) {
      table.value = options.fixed.table
      expanded.value = true
      relation.value = options.fixed.relation
      applyNameDefaults(options.fixed.table)
      resetView()
    }
  }

  const tables = computed(() => source.tableOrder.filter(key => source.tables[key]).map(key => ({
    value: key,
    title: source.tables[key]!.label ?? key,
    props: { subtitle: key },
  })))
  const summary = computed(() => table.value === null ? null : source.tables[table.value] ?? null)

  // 指向所選的表的 ref 欄位。沒有時「展開頁」停用
  const relations = computed(() => table.value === null ? [] : childRelationsOf(table.value, source.tables, source.tableOrder))
  const relationItems = computed(() => relations.value.map(item => ({ value: relationKey(item), title: item.title })))
  // 展開頁沒有詳細頁與圖表的類型
  const types = computed(() => [...Object.entries(VIEW_LAYOUTS).map(([value, { title }]) => ({ value, title })), { value: 'chart', title: 'chart' }]
    .map(item => ({ ...item, props: { disabled: expanded.value && (item.value === 'header' || item.value === 'chart') } })))

  const kind = computed<PageKind>(() => {
    if (expanded.value) {
      return 'child'
    }
    if (type.value === 'header') {
      return 'detail'
    }
    return type.value === 'chart' ? 'chart' : 'list'
  })
  const folder = computed<PageFolder>(() => {
    if (kind.value !== 'list' && kind.value !== 'chart') {
      return 'row'
    }
    return reference.value ? 'reference' : 'table'
  })
  // 示意圖的版面。圖表沒有示意圖
  const viewLayout = computed<ViewLayout | null>(() => type.value === 'chart' ? null : type.value)
  // 示意圖的欄位所屬的表。展開頁為子表
  const sketchSummary = computed(() => kind.value === 'child' ? (relation.value ? source.tables[relation.value.child] ?? null : null) : summary.value)
  const showSketch = computed(() => kind.value !== 'chart' && (kind.value !== 'detail' || hasHeader.value))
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

  // 檔名與未修改過的標題改為目前的表與類型的預設值。展開頁以子表為準，已用於其他頁面的檔名不作為預設值
  function applyNameDefaults (key: string): void {
    if (kind.value === 'child') {
      const child = relation.value?.child
      const value = child === undefined ? '' : defaultChildPageName(key, child, source.paths)
      name.value = options.takenNames?.().includes(value) ? '' : value
      if (!titleEdited.value) {
        title.value = child === undefined ? '' : defaultPageTitle('child', source.tables[child]?.label ?? child)
      }
      return
    }
    name.value = defaultPageName(key, folder.value, source.paths, kind.value === 'chart')
    if (!titleEdited.value) {
      title.value = defaultPageTitle(kind.value, summary.value?.label ?? key)
    }
  }

  // 圖表沒有示意圖，換回其他類型時改為預設值
  function resetView (): void {
    view.value = sketchSummary.value && viewLayout.value ? defaultView(viewLayout.value, sketchSummary.value) : {}
  }

  // 換表時，檔名、標題、各位置與圖表改為此表的預設值，並清除子表區塊的勾選。新的表沒有子表時，取消展開頁
  function selectTable (key: string): void {
    table.value = key
    checkedBlocks.value = []
    chart.value = source.tables[key] ? defaultChart(source.tables[key]) : null
    relation.value = relations.value[0] ?? null
    if (relation.value === null) {
      expanded.value = false
    }
    applyNameDefaults(key)
    resetView()
  }

  // 保留兩個類型都有的位置。種類改變時，檔名與標題也改為預設值，並清除子表區塊的勾選
  function selectType (value: PageType): void {
    const before = kind.value
    type.value = value
    if (table.value === null) {
      return
    }
    if (kind.value !== before) {
      checkedBlocks.value = []
      applyNameDefaults(table.value)
    }
    if (sketchSummary.value && value !== 'chart') {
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
    applyNameDefaults(table.value)
    resetView()
  }

  // 換子表時，檔名、標題與各位置改為此子表的預設值
  function selectRelation (value: string): void {
    relation.value = relations.value.find(item => relationKey(item) === value) ?? null
    if (table.value !== null) {
      applyNameDefaults(table.value)
    }
    resetView()
  }

  function editName (value: string): void {
    name.value = value
  }

  function editView (value: ViewSelection): void {
    view.value = value
  }

  function editChart (value: ChartSpec): void {
    chart.value = value
  }

  function editTitle (value: string): void {
    title.value = value
    titleEdited.value = true
  }

  // 切換時檔名改為該情況的預設值
  function selectReference (value: boolean | null): void {
    reference.value = value === true
    if (table.value !== null) {
      name.value = defaultPageName(table.value, folder.value, source.paths, kind.value === 'chart')
    }
  }

  function selectHeader (value: boolean | null): void {
    hasHeader.value = value === true
  }

  function selectInsert (value: boolean | null): void {
    insert.value = value === true
  }

  const nameError = computed(() => {
    if (table.value === null || name.value === '' || options.paused?.()) {
      return null
    }
    if (options.takenNames?.().includes(name.value)) {
      return '同一次新增中的其他頁面已使用此檔名。'
    }
    return kind.value === 'child'
      ? childPageNameError(table.value, name.value, source.paths)
      : pageNameError(table.value, name.value, folder.value, source.paths)
  })
  // 沒有錯誤時，於檔名下方顯示網址。引用畫面沒有網址，改為顯示路徑
  const nameHint = computed(() => {
    if (table.value === null || name.value === '' || nameError.value !== null) {
      return ''
    }
    if (folder.value === 'row') {
      return `/${table.value}/:id${name.value === 'index' ? '' : `/${name.value}`}`
    }
    return reference.value ? `_ref/${name.value}.vue` : routeOfPage(pageFileOf(table.value, name.value, 'table')) ?? ''
  })
  // 第一頁：表、子表、檔名與標題
  const basicValid = computed(() => summary.value !== null
    && sketchSummary.value !== null
    && name.value !== ''
    && nameError.value === null
    && (folder.value === 'reference' || title.value.trim() !== ''))
  // 第二頁：示意圖的各位置或圖表
  const contentValid = computed(() => sketchSummary.value !== null
    && (!showSketch.value || viewLayout.value === null || viewError(viewLayout.value, view.value, sketchSummary.value) === null)
    && (kind.value !== 'chart' || (chart.value !== null && chartError(chart.value, sketchSummary.value) === null)))
  const valid = computed(() => basicValid.value && contentValid.value)

  /** 送出的請求。須先選擇表。children 為詳細頁的子表區塊 */
  function requestOf (children: ChildBlockRequest[] = []): NewPageRequest {
    const base = { table: table.value!, name: name.value }
    const value = type.value
    if (value === 'header') {
      return { ...base, kind: 'detail', title: title.value.trim(), header: hasHeader.value ? view.value : null, children }
    }
    if (value === 'chart') {
      return { ...base, kind: 'chart', reference: reference.value, title: reference.value ? '' : title.value.trim(), chart: chart.value! }
    }
    if (expanded.value) {
      const { child, ref } = relation.value!
      return { ...base, kind: 'child', child, ref, title: title.value.trim(), layout: value, view: view.value, insert: insert.value && hasDetail.value }
    }
    return {
      ...base,
      kind: 'list',
      reference: reference.value,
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

  return {
    type,
    expanded,
    table,
    name,
    reference,
    title,
    hasHeader,
    relation,
    insert,
    view,
    chart,
    viewLayout,
    tables,
    summary,
    relations,
    relationItems,
    types,
    kind,
    folder,
    sketchSummary,
    showSketch,
    hasDetail,
    fixed,
    blockItems,
    newBlocks,
    nameError,
    nameHint,
    basicValid,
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
    editTitle,
    selectReference,
    selectHeader,
    selectInsert,
    requestOf,
    blockOf,
  }
}
