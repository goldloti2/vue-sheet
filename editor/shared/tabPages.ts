// 以現有的頁面建立頁籤頁：可選的頁面、頁籤的檢查與匯入的元件名稱
import { PAGES_DIR } from './tableFiles.ts'

/** 可以作為頁籤的現有頁面 */
export interface TabCandidate {
  path: string
  /** 頁籤的名稱的預設值：有網址的頁面為其標題，引用畫面為檔名 */
  title: string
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
