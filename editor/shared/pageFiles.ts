// 由範本新增頁面：頁面的路徑、輸入的檢查，以及各版面的位置
import type { TableColumn, TableSummary } from './api.ts'
import { PAGES_DIR } from './tableFiles.ts'

export type ListLayout = 'list' | 'profile' | 'gallery' | 'card'

/** 版面中的一個位置。card 的 id 為「層.位置」 */
export interface ViewPosition {
  id: string
  label: string
  /** 圖片的位置，只放 image 欄位 */
  image: boolean
}

/** 位置的 id 對應欄位的 key。留空的位置沒有項目 */
export type ViewSelection = Readonly<Record<string, string>>

export interface NewPageRequest {
  table: string
  /** 檔名，不含 .vue */
  name: string
  /** 引用畫面：寫入 _ref/，沒有網址 */
  reference: boolean
  /** 頁面的標題。引用畫面不使用 */
  title: string
  layout: ListLayout
  view: ViewSelection
}

export interface NewPageResult {
  /** 新建的檔案 */
  created: string[]
}

/** 每一列的稱呼，於 labelColumn 未設定時使用 */
export const ROW_LABEL_KEY = '$label'

const text = (id: string, label: string): ViewPosition => ({ id, label, image: false })
const image = (id: string, label: string): ViewPosition => ({ id, label, image: true })

/** 各版面的名稱與位置。標題為第一個位置 */
export const LIST_LAYOUTS: Readonly<Record<ListLayout, { title: string, positions: readonly ViewPosition[] }>> = {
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
}

export function pageFileOf (table: string, name: string, reference: boolean): string {
  return `${PAGES_DIR}${table}/${reference ? '_ref/' : ''}${name}.vue`
}

/** 檔名不可使用時的原因。可以使用時為 null */
export function pageNameError (table: string, name: string, reference: boolean, paths: readonly string[]): string | null {
  if (name === '') {
    return '請輸入檔名。'
  }
  // 引用畫面為元件，以大寫開頭
  const first = name.charAt(0)
  if (!/^[a-z][a-z\d]*$/i.test(name) || first !== (reference ? first.toUpperCase() : first.toLowerCase())) {
    return `檔名只能使用英文字母與數字，且第一個字為${reference ? '大寫' : '小寫'}英文字母。`
  }
  if (paths.includes(pageFileOf(table, name, reference))) {
    return `已有檔案 ${name}.vue。`
  }
  return !reference && paths.some(path => path.startsWith(`${PAGES_DIR}${table}/${name}/`)) ? `已有資料夾 ${name}。` : null
}

/** 檔名的預設值：頁面為 index，引用畫面為表名加 List。已有此檔時為空白 */
export function defaultPageName (table: string, reference: boolean, paths: readonly string[]): string {
  const name = reference ? `${table.charAt(0).toUpperCase()}${table.slice(1)}List` : 'index'
  return paths.includes(pageFileOf(table, name, reference)) ? '' : name
}

function fits (position: ViewPosition, column: TableColumn): boolean {
  return position.image === (column.type === 'image')
}

/** 表可以使用的位置：沒有 image 欄位時沒有圖片的位置 */
export function positionsOf (layout: ListLayout, summary: TableSummary): ViewPosition[] {
  return LIST_LAYOUTS[layout].positions.filter(position => !position.image || summary.columns.some(column => fits(position, column)))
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
export function defaultView (layout: ListLayout, summary: TableSummary): ViewSelection {
  return { [LIST_LAYOUTS[layout].positions[0]!.id]: labelKeyOf(summary) }
}

/** 換成另一個版面：保留兩個版面都有的位置，沒有任何位置時為預設值 */
export function changeLayout (view: ViewSelection, layout: ListLayout, summary: TableSummary): ViewSelection {
  const ids = new Set(positionsOf(layout, summary).map(position => position.id))
  const kept = Object.fromEntries(Object.entries(view).filter(([id]) => ids.has(id)))
  return Object.keys(kept).length > 0 ? kept : defaultView(layout, summary)
}

/** 各位置的欄位不可使用時的原因。可以使用時為 null */
export function viewError (layout: ListLayout, view: ViewSelection, summary: TableSummary): string | null {
  const positions = positionsOf(layout, summary)
  for (const [id, key] of Object.entries(view)) {
    const position = positions.find(item => item.id === id)
    if (!position || !positionOptions(position, summary).some(option => option.key === key)) {
      return `「${position?.label ?? id}」不能使用欄位 ${key}。`
    }
  }
  return Object.keys(view).length > 0 ? null : '請至少選擇一個位置的欄位。'
}
