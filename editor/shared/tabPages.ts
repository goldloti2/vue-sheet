// 頁籤頁：可選的頁面、依欄位分頁籤的欄位、頁籤的檢查與匯入的元件名稱
import type { TableColumn, TableSummary } from './api.ts'
import { PAGES_DIR } from './tableFiles.ts'

/** 可以作為頁籤的現有頁面 */
export interface TabCandidate {
  path: string
  /** 頁籤的名稱的預設值：有網址的頁面為其標題，引用畫面為檔名 */
  title: string
  /** 唯一的 useListPage 列出的表。沒有或有多個時為 null */
  table: string | null
  /** defineProps 中選填的 prop 的名稱 */
  props: string[]
}

/** 頁籤頁的一個頁籤 */
export interface TabRequest {
  /** 頁籤中的頁面的路徑 */
  page: string
  name: string
}

/** 表單中的一個頁籤。尚未選擇頁面時 page 為 null */
export interface TabInput {
  page: string | null
  name: string
}

/** 頁籤頁至少須有的頁籤數 */
export const MIN_TABS = 2

// 頁籤的名稱寫在模板的字串中，不可含引號與反斜線
const TAB_NAME_FORBIDDEN = /["'\\`]/

/** 可以作為頁籤的路徑：pages/ 中的 .vue，首頁、登入頁與路徑中有 [ ] 的頁面除外。內容的條件由服務檢查 */
export function isTabCandidatePath (path: string): boolean {
  if (!path.startsWith(PAGES_DIR) || !path.endsWith('.vue')) {
    return false
  }
  const relative = path.slice(PAGES_DIR.length)
  return relative.includes('/') && !relative.includes('[')
}

/** 頁籤不可使用時的原因。candidates 為可選的頁面的路徑。可以使用時為 null */
export function tabsError (tabs: readonly TabInput[], candidates: readonly string[] | null = null): string | null {
  if (tabs.length < MIN_TABS) {
    return `至少須有 ${MIN_TABS} 個頁籤。`
  }
  if (tabs.some(tab => tab.page === null)) {
    return '請選擇每個頁籤的頁面。'
  }
  if (tabs.some(tab => tab.name.trim() === '')) {
    return '請輸入每個頁籤的名稱。'
  }
  const pages = new Set<string>()
  const names = new Set<string>()
  for (const tab of tabs) {
    const name = tab.name.trim()
    if (candidates !== null && !candidates.includes(tab.page!)) {
      return `${tab.page} 不能作為頁籤。`
    }
    if (pages.has(tab.page!)) {
      return `${tab.page!.slice(PAGES_DIR.length)} 重複。`
    }
    if (TAB_NAME_FORBIDDEN.test(name)) {
      return `頁籤「${name}」的名稱不可含引號與反斜線。`
    }
    if (names.has(name)) {
      return `頁籤「${name}」重複。`
    }
    pages.add(tab.page!)
    names.add(name)
  }
  return null
}

/** 依欄位分頁籤時可選的欄位：至少有兩個 options 的 select 欄位與 boolean 欄位，包括虛擬欄位 */
export function tabColumnsOf (summary: TableSummary): TableColumn[] {
  return summary.columns.filter(column => column.type === 'boolean' || (column.type === 'select' && (column.options?.length ?? 0) >= MIN_TABS))
}

/** boolean 欄位的頁籤的名稱的預設值：是、否 */
export const BOOLEAN_TAB_NAMES = ['是', '否'] as const

// JS 的保留字，以及 Vue 不可作為 prop 的名稱
const RESERVED_NAMES: ReadonlySet<string> = new Set([
  'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false',
  'finally', 'for', 'function', 'if', 'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package', 'private', 'protected',
  'public', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield',
  'key', 'ref',
])

// 新的頁籤用列表的範本（_ref/list.vue 與 _ref/card-list.vue）中宣告的名稱。欄位的 key 為這些名稱或保留字時不能作為 prop
const TAB_LIST_NAMES: ReadonlySet<string> = new Set([
  'RowOf', 'ListPage', 'useActions', 'useListPage', 'defineView', 'defineCardView',
  'extraMatch', 'match', 'rows', 'loading', 'error', 'selection', 'newAction', 'bulkDelete', 'edit', 'remove', 'view',
])

/** 欄位的 key 為新的頁籤用列表中已有的名稱 */
export function isTabListName (key: string): boolean {
  return TAB_LIST_NAMES.has(key) || RESERVED_NAMES.has(key)
}

/** 複製列表頁而成的列表不能以 key 作為 prop 時的原因：原頁已有的名稱或保留字。可以使用時為 null */
export function originNameError (key: string, names: readonly string[]): string | null {
  return names.includes(key) || RESERVED_NAMES.has(key) ? `原頁已有 ${key} 這個名稱，不能作為 prop。` : null
}

/**
 * 依欄位分頁籤不可使用時的原因。tabs 為 select 自訂的選項（null 為全部的選項）或 boolean 的是與否的名稱。
 * newList 為新增頁籤用列表。可以使用時為 null
 */
export function columnTabsError (column: TableColumn | undefined, tabs: readonly string[] | null, newList: boolean): string | null {
  if (column === undefined) {
    return '請選擇表與欄位。'
  }
  if (column.type !== 'boolean' && (column.type !== 'select' || (column.options?.length ?? 0) < MIN_TABS)) {
    return `${column.key} 不是有選項的 select 欄位或 boolean 欄位。`
  }
  if (newList && isTabListName(column.key)) {
    return `新的列表中已有 ${column.key} 這個名稱，請選擇現有的列表。`
  }
  if (column.type === 'boolean') {
    const names = (tabs ?? []).map(name => name.trim())
    if (names.length !== 2 || names.includes('')) {
      return '請輸入是與否的頁籤名稱。'
    }
    if (names.some(name => TAB_NAME_FORBIDDEN.test(name))) {
      return '頁籤的名稱不可含引號與反斜線。'
    }
    return names[0] === names[1] ? '是與否的頁籤名稱不可相同。' : null
  }
  if (tabs === null) {
    return null
  }
  if (tabs.length < MIN_TABS) {
    return `至少須有 ${MIN_TABS} 個頁籤。`
  }
  const missing = tabs.find(tab => !column.options!.includes(tab))
  if (missing !== undefined) {
    return `${missing} 不是 ${column.key} 的選項。`
  }
  const repeated = tabs.find((tab, index) => tabs.indexOf(tab) !== index)
  return repeated === undefined ? null : `頁籤「${repeated}」重複。`
}

/** 可以作為依此欄位分頁籤的列表：_ref/ 中、列出這張表，且有此欄位的選填 prop */
export function isTabListFor (candidate: TabCandidate, table: string, column: string): boolean {
  return candidate.path.slice(PAGES_DIR.length).split('/').includes('_ref') && candidate.table === table && candidate.props.includes(column)
}

function pascalCase (text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// 一個頁面的元件名稱：_ref/ 中的檔案為檔名，index.vue 為資料夾加 Page，其他為資料夾加檔名
function componentNameOf (page: string): string {
  const parts = page.slice(PAGES_DIR.length, -'.vue'.length).split('/')
  const file = parts.at(-1)!
  if (parts.includes('_ref')) {
    return pascalCase(file)
  }
  const folders = parts.slice(0, -1).map(part => pascalCase(part)).join('')
  return file === 'index' ? `${folders}Page` : `${folders}${pascalCase(file)}`
}

/** 匯入各頁面的元件名稱，依頁籤的順序。與 reserved 或前面的名稱重複時加上數字 */
export function tabComponentNames (pages: readonly string[], reserved: readonly string[] = ['TabPage']): string[] {
  const used = new Set(reserved)
  return pages.map(page => {
    const base = componentNameOf(page)
    let name = base
    for (let index = 2; used.has(name); index += 1) {
      name = `${base}${index}`
    }
    used.add(name)
    return name
  })
}

/** 頁籤頁匯入頁面的路徑 */
export function tabImportPath (page: string): string {
  return `@/pages/${page.slice(PAGES_DIR.length)}`
}
