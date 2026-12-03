// 由範本新增頁面：頁面的路徑、輸入的檢查，以及各版面與標頭的位置
import type { TableColumn, TableSummary } from './api.ts'
import type { ChartSpec } from './chartPages.ts'
import type { TabRequest } from './tabPages.ts'
import { PAGES_DIR } from './tableFiles.ts'

export type PageKind = 'list' | 'detail' | 'child' | 'chart' | 'tabs'

export type ListLayout = 'list' | 'profile' | 'gallery' | 'card'

/** 小視窗的類型：列表的版面，或詳細頁（位置為標頭） */
export type ViewLayout = ListLayout | 'header'

/** 頁面所在的資料夾：表的資料夾、_ref/ 或 [id]/ */
export type PageFolder = 'table' | 'reference' | 'row'

/** 版面中的一個位置。card 的 id 為「層.位置」 */
export interface ViewPosition {
  id: string
  label: string
  /** 圖片的位置，只放 image 欄位 */
  image: boolean
}

/** 位置的 id 對應欄位的 key。留空的位置沒有項目 */
export type ViewSelection = Readonly<Record<string, string>>

interface PageRequestBase {
  table: string
  /** 檔名，不含 .vue */
  name: string
  /** 頁面的標題。引用畫面不使用 */
  title: string
}

export interface ListPageRequest extends PageRequestBase {
  kind: 'list'
  /** 引用畫面：寫入 _ref/，沒有網址 */
  reference: boolean
  /** 引用畫面所在的資料夾，pages/ 中的資料夾名稱。有網址的頁面為表的資料夾 */
  directory: string
  layout: ListLayout
  view: ViewSelection
}

/** 新的詳細頁中的一個子表區塊 */
export interface ChildBlockRequest {
  child: string
  ref: string
  /** 展開頁的檔名，位於詳細頁的 [id]/ */
  name: string
  /** 區塊的標題，新的展開頁也以此為標題 */
  title: string
  /** 新的展開頁的版面與各位置。null 時使用現有的展開頁 */
  page: { layout: ListLayout, view: ViewSelection } | null
}

export interface DetailPageRequest extends PageRequestBase {
  kind: 'detail'
  /** 標頭的各位置。null 時沒有標頭 */
  header: ViewSelection | null
  /** 依序加在欄位區下方的子表區塊 */
  children: ChildBlockRequest[]
}

/** 子表的展開頁。table 為父表，檔案位於父表的 [id]/ */
export interface ChildPageRequest extends PageRequestBase {
  kind: 'child'
  /** 子表 */
  child: string
  /** 子表指向父表的 ref 欄位的 key */
  ref: string
  layout: ListLayout
  view: ViewSelection
  /** 在父表的詳細頁加入子表區塊 */
  insert: boolean
}

/** 圖表頁 */
export interface ChartPageRequest extends PageRequestBase {
  kind: 'chart'
  /** 引用畫面：寫入 _ref/，沒有網址 */
  reference: boolean
  /** 引用畫面所在的資料夾，pages/ 中的資料夾名稱。有網址的頁面為表的資料夾 */
  directory: string
  chart: ChartSpec
}

/** 新的頁籤用列表：寫入資料夾的 _ref/ */
export interface TabListRequest {
  directory: string
  name: string
  layout: ListLayout
  view: ViewSelection
}

/** 複製列表頁而成的頁籤用列表：寫入資料夾的 _ref/，內容取自 from */
export interface CopiedListRequest {
  directory: string
  name: string
  /** 原頁的路徑 */
  from: string
}

/** 頁籤頁的頁籤：每個頁籤為一個現有的頁面，或依欄位的值分頁籤，各頁籤為同一個列表 */
export type TabsSource
  = | { kind: 'pages', tabs: TabRequest[] }
    | {
      kind: 'column'
      /** 列出的表，與頁籤頁所在的資料夾無關 */
      table: string
      column: string
      /** select 自訂的選項（null 為全部的選項），或 boolean 的是與否的名稱 */
      tabs: string[] | null
      /** 現有的頁籤用列表的路徑、新的列表，或複製列表頁而成的列表 */
      list: string | TabListRequest | CopiedListRequest
    }

/** 頁籤頁。不屬於任何表 */
export interface TabsPageRequest {
  kind: 'tabs'
  /** pages/ 中的資料夾名稱：表的資料夾或獨立頁面的資料夾 */
  directory: string
  /** 檔名，不含 .vue */
  name: string
  /** 頁面的標題。引用畫面不使用 */
  title: string
  /** 引用畫面：寫入 _ref/，沒有網址 */
  reference: boolean
  source: TabsSource
}

/** 可以加入頁籤頁的列表頁（原頁），由服務讀取 */
export interface TabOrigin {
  path: string
  /** useListPage 列出的表 */
  table: string
  /** 原頁所在的資料夾與檔名，不含 .vue */
  directory: string
  name: string
  /** <route> 的標題。沒有時為空白 */
  title: string
  /** ListPage 的 item。不是列表的版面時為 null */
  layout: ListLayout | null
  /** 原頁已有的名稱：最上層宣告的名稱、prop 與 match 中的 key，不能作為新的 prop */
  names: string[]
  /** 匯入原頁的檔案 */
  importers: string[]
}

/** 可以加入頁籤頁的路徑：pages/資料夾/檔名.vue，路徑中沒有 _ref 與 [ ]。內容的條件由服務檢查 */
export function isTabOriginPath (path: string): boolean {
  if (!path.startsWith(PAGES_DIR) || !path.endsWith('.vue')) {
    return false
  }
  const parts = path.slice(PAGES_DIR.length).split('/')
  return parts.length === 2 && parts[0] !== '_ref' && !path.includes('[')
}

export type NewPageRequest = ListPageRequest | DetailPageRequest | ChildPageRequest | ChartPageRequest | TabsPageRequest

/** 刪除頁面時一併修改與須自行修改的檔案 */
export interface PageDeletion {
  path: string
  /** 移除子表區塊或頁籤的檔案，以及各區塊的標題或各頁籤的名稱 */
  removals: { file: string, kind: 'child' | 'tab', titles: string[] }[]
  /** 匯入此頁、不修改的檔案 */
  importers: string[]
}

export interface DeletePageResult {
  deleted: string
  /** 修改的既有檔案 */
  edited: string[]
}

// 框架的頁面，不能刪除
const FRAMEWORK_PAGES = new Set([`${PAGES_DIR}index.vue`, `${PAGES_DIR}login.vue`])

/** 可以由編輯器刪除的頁面：pages/ 中的 .vue，首頁與登入頁除外 */
export function isDeletablePage (path: string): boolean {
  return path.startsWith(PAGES_DIR) && path.endsWith('.vue') && !FRAMEWORK_PAGES.has(path)
}

export interface NewPageResult {
  /** 新建的檔案 */
  created: string[]
  /** 修改的既有檔案 */
  edited: string[]
  /** 須告知使用者的事，例如無法加入子表區塊的原因 */
  notice: string | null
}

/** 指向一張表的 ref 欄位，即一份展開頁的子表 */
export interface ChildRelation {
  child: string
  ref: string
  /** 選單中的名稱：子表名（欄位名） */
  title: string
}

/** 每一列的稱呼，於 labelColumn 未設定時使用 */
export const ROW_LABEL_KEY = '$label'

const text = (id: string, label: string): ViewPosition => ({ id, label, image: false })
const image = (id: string, label: string): ViewPosition => ({ id, label, image: true })

/** 列表的版面 */
export const LIST_LAYOUTS: readonly ListLayout[] = ['list', 'profile', 'gallery', 'card']

/** 各類型於選單中的名稱與位置，依選單的順序。標題為第一個位置 */
export const VIEW_LAYOUTS: Readonly<Record<ViewLayout, { title: string, positions: readonly ViewPosition[] }>> = {
  list: { title: 'deck', positions: [text('title', '標題'), text('subtitle', '副標'), text('summary', '摘要'), text('aside', '補充'), image('image', '圖片')] },
  profile: { title: 'profile', positions: [text('title', '標題'), text('subtitle', '副標'), image('image', '圖片')] },
  gallery: { title: 'gallery', positions: [text('title', '標題'), text('subtitle', '副標'), image('image', '圖片')] },
  card: {
    title: 'card',
    positions: [
      text('header.title', '標題'),
      text('header.subtitle', '副標'),
      image('header.image', '頭像'),
      image('body.image', '預覽圖'),
      text('body.title', '內容標題'),
      text('body.subtitle', '內容副標'),
      text('body.summary', '摘要'),
    ],
  },
  header: { title: 'detail', positions: [text('title', '標題'), text('subtitle', '副標'), text('summary', '摘要'), image('image', '圖片')] },
}

const FOLDER_PATHS: Readonly<Record<PageFolder, string>> = { table: '', reference: '_ref/', row: '[id]/' }

export function pageFolderOf (request: NewPageRequest): PageFolder {
  if (request.kind === 'detail' || request.kind === 'child') {
    return 'row'
  }
  return request.reference ? 'reference' : 'table'
}

/** 新頁面所在的資料夾：引用畫面與頁籤頁為所選的資料夾，其他頁面為表的資料夾 */
export function pageDirectoryOf (request: NewPageRequest): string {
  if (request.kind === 'tabs') {
    return request.directory
  }
  return (request.kind === 'list' || request.kind === 'chart') && request.reference ? request.directory : request.table
}

/** pages/ 中現有的獨立頁面的資料夾，即表以外的資料夾，依名稱排序 */
export function standaloneDirectories (paths: readonly string[], tables: Iterable<string>): string[] {
  const keys = new Set(tables)
  const found = new Set(paths.filter(path => path.startsWith(PAGES_DIR))
    .map(path => path.slice(PAGES_DIR.length).split('/'))
    .filter(parts => parts.length > 1 && /^[a-z]/i.test(parts[0]!) && !keys.has(parts[0]!))
    .map(parts => parts[0]!))
  return [...found].toSorted()
}

/** 資料夾不可使用時的原因：表的資料夾或獨立頁面的資料夾，命名規則與表的代號相同。可以使用時為 null */
export function directoryError (directory: string, paths: readonly string[]): string | null {
  if (directory === '') {
    return '請選擇或輸入資料夾。'
  }
  if (!/^[a-z][a-z\d]*$/i.test(directory) || directory.charAt(0) !== directory.charAt(0).toLowerCase()) {
    return '資料夾只能使用英文字母與數字，且第一個字為小寫英文字母。'
  }
  return paths.includes(`${PAGES_DIR}${directory}.vue`) ? `已有頁面 ${directory}.vue，資料夾不能同名。` : null
}

export function pageFileOf (table: string, name: string, folder: PageFolder): string {
  return `${PAGES_DIR}${table}/${FOLDER_PATHS[folder]}${name}.vue`
}

/** 檔名不可使用時的原因。可以使用時為 null */
export function pageNameError (table: string, name: string, folder: PageFolder, paths: readonly string[]): string | null {
  if (name === '') {
    return '請輸入檔名。'
  }
  // 第一個字可為大寫或小寫
  if (!/^[a-z][a-z\d]*$/i.test(name)) {
    return '檔名只能使用英文字母與數字，且第一個字為英文字母。'
  }
  if (paths.includes(pageFileOf(table, name, folder))) {
    return `已有檔案 ${name}.vue。`
  }
  return folder === 'table' && paths.some(path => path.startsWith(`${PAGES_DIR}${table}/${name}/`)) ? `已有資料夾 ${name}。` : null
}

/** 有網址的頁面的檔名的預設值 */
const ROUTE_NAMES = { list: 'index', chart: 'chart', tabs: 'tabs' } as const
/** 引用畫面的檔名的預設值的字尾 */
const REFERENCE_SUFFIXES = { list: 'List', chart: 'Chart', tabs: 'Tabs' } as const

/**
 * 檔名的預設值：列表為 index，圖表為 chart，頁籤頁為 tabs，獨立頁面的資料夾中的頁籤頁為 index。
 * 引用畫面為 base（表名或資料夾）加 List、Chart 或 Tabs。已有此檔時為空白
 */
export function defaultPageName (directory: string, folder: PageFolder, paths: readonly string[], kind: 'list' | 'chart' | 'tabs' = 'list', base = directory, tableFolder = true): string {
  let name: string = ROUTE_NAMES[kind]
  if (folder === 'reference') {
    name = `${base.charAt(0).toUpperCase()}${base.slice(1)}${REFERENCE_SUFFIXES[kind]}`
  } else if (kind === 'tabs' && !tableFolder) {
    name = 'index'
  }
  return paths.includes(pageFileOf(directory, name, folder)) ? '' : name
}

/** 表的詳細頁 */
export function detailPageFileOf (table: string): string {
  return pageFileOf(table, 'index', 'row')
}

/** 展開頁的檔名不可使用時的原因。index 留給詳細頁 */
export function childPageNameError (table: string, name: string, paths: readonly string[]): string | null {
  return name === 'index' ? 'index 為詳細頁的檔名，展開頁不能使用。' : pageNameError(table, name, 'row', paths)
}

/** 展開頁的檔名的預設值：子表的代號。已有此檔時為空白 */
export function defaultChildPageName (table: string, child: string, paths: readonly string[]): string {
  return paths.includes(pageFileOf(table, child, 'row')) ? '' : child
}

/** 指向此表的 ref 欄位，依 schemas 的順序。虛擬欄位與沒有登記的子表除外 */
export function childRelationsOf (table: string, tables: Readonly<Record<string, TableSummary>>, order: readonly string[]): ChildRelation[] {
  return order.flatMap(child => {
    const summary = tables[child]
    return (summary?.columns ?? [])
      .filter(column => column.type === 'ref' && !column.virtual && column.refTable === table)
      .map(column => ({ child, ref: column.key, title: `${summary!.label ?? child}（${column.label ?? column.key}）` }))
  })
}

/** 標題的預設值：列表、展開頁與圖表為表名，詳細頁為表名加「詳細」。展開頁的表名為子表的表名 */
export function defaultPageTitle (kind: PageKind, label: string): string {
  return kind === 'detail' ? `${label}詳細` : label
}

function fits (position: ViewPosition, column: TableColumn): boolean {
  return position.image === (column.type === 'image')
}

/** 表可以使用的位置：沒有 image 欄位時沒有圖片的位置 */
export function positionsOf (layout: ViewLayout, summary: TableSummary): ViewPosition[] {
  return VIEW_LAYOUTS[layout].positions.filter(position => !position.image || summary.columns.some(column => fits(position, column)))
}

// 標題的預設欄位。labelColumn 不是此表的欄位時為 $label
function labelKeyOf (summary: TableSummary): string {
  return summary.columns.some(column => column.key === summary.labelColumn) ? summary.labelColumn! : ROW_LABEL_KEY
}

/** 一個位置可以選的 key 與名稱 */
export function positionOptions (position: ViewPosition, summary: TableSummary): { key: string, label: string }[] {
  const columns = summary.columns.filter(column => fits(position, column)).map(column => ({ key: column.key, label: column.label ?? column.key }))
  return position.image || labelKeyOf(summary) !== ROW_LABEL_KEY ? columns : [...columns, { key: ROW_LABEL_KEY, label: '稱呼' }]
}

/** 版面的預設值：只有標題 */
export function defaultView (layout: ViewLayout, summary: TableSummary): ViewSelection {
  return { [VIEW_LAYOUTS[layout].positions[0]!.id]: labelKeyOf(summary) }
}

/** 換成另一個版面：保留兩個版面都有的位置，沒有任何位置時為預設值 */
export function changeLayout (view: ViewSelection, layout: ViewLayout, summary: TableSummary): ViewSelection {
  const ids = new Set(positionsOf(layout, summary).map(position => position.id))
  const kept = Object.fromEntries(Object.entries(view).filter(([id]) => ids.has(id)))
  return Object.keys(kept).length > 0 ? kept : defaultView(layout, summary)
}

/** 各位置的欄位不可使用時的原因。可以使用時為 null */
export function viewError (layout: ViewLayout, view: ViewSelection, summary: TableSummary): string | null {
  const positions = positionsOf(layout, summary)
  for (const [id, key] of Object.entries(view)) {
    const position = positions.find(item => item.id === id)
    if (!position || !positionOptions(position, summary).some(option => option.key === key)) {
      return `「${position?.label ?? id}」不能使用欄位 ${key}。`
    }
  }
  return Object.keys(view).length > 0 ? null : '請至少選擇一個位置的欄位。'
}
