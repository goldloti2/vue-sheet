// 預覽的資料形狀。預覽為 vue-build 的 dev server，於子程序中執行

import type { Problem } from './checks.ts'
import { routeOfPage } from './navigationForm.ts'
import { PAGES_DIR } from './tableFiles.ts'

/** mock 為本地測試（假後端），fake 為線上測試（vue-build/.env.fake.local 中的 Sheet），sheet 為線上正式（vue-build/.env 中的 Sheet） */
export type PreviewSource = 'mock' | 'sheet' | 'fake'

export const PREVIEW_SOURCES: readonly PreviewSource[] = ['mock', 'fake', 'sheet']

export interface PreviewStatus {
  source: PreviewSource
  state: 'starting' | 'running' | 'error'
  /** 預覽的網址。尚未啟動時為 null */
  url: string | null
  error: string | null
  /** 各資料來源能否使用。不能使用時為原因 */
  unavailable: Partial<Record<PreviewSource, string>>
}

export interface ConsoleEntry {
  /** page 為預覽頁面中的 console 與錯誤，server 為 dev server 的輸出 */
  origin: 'page' | 'server'
  level: 'info' | 'warn' | 'error'
  text: string
  time: number
}

/** 預覽改用未儲存的內容。text 為 null 時改回檔案的內容 */
export interface PreviewDraft {
  path: string
  text: string | null
}

// 預覽頁面與編輯器之間的 postMessage
export const PREVIEW_MESSAGE_TAG = 'vue-sheet-preview'

export type PreviewPageMessage
  = | { tag: typeof PREVIEW_MESSAGE_TAG, kind: 'console', level: ConsoleEntry['level'], text: string }
  /** Vite 一次只有一個錯誤。problem 為 null 時錯誤已消除 */
    | { tag: typeof PREVIEW_MESSAGE_TAG, kind: 'vite-error', problem: Problem | null }

/** 預覽前往的頁面：固定的網址，或某張表的一列的頁面。suffix 為 id 之後的部分，例如 /item */
export type PreviewTarget
  = | { kind: 'route', route: string }
    | { kind: 'row', table: string, suffix: string }

export type PreviewCommand
  = | { tag: typeof PREVIEW_MESSAGE_TAG, kind: 'reload' }
    | { tag: typeof PREVIEW_MESSAGE_TAG, kind: 'open-page', target: PreviewTarget }

/** 開啟此檔時預覽前往的頁面。_ref/、登入頁與 pages/ 以外的檔案為 null */
export function previewTargetOf (path: string): PreviewTarget | null {
  const row = new RegExp(String.raw`^${PAGES_DIR}(\w+)/\[id\]/(\w+)\.vue$`).exec(path)
  if (row) {
    return { kind: 'row', table: row[1]!, suffix: row[2] === 'index' ? '' : `/${row[2]}` }
  }
  const route = routeOfPage(path)
  return route === null ? null : { kind: 'route', route }
}

export const PREVIEW_STATUS_EVENT = 'editor:preview-status'
export const PREVIEW_LOG_EVENT = 'editor:preview-log'
