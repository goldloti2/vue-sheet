// 預覽頁面的橋接：預覽的 dev server 把此檔注入 index.html
// 把 console 的警告與錯誤、未捕捉的錯誤轉送至控制台，Vite 的錯誤轉送至問題分頁，並接收重新整理與換頁的指令

import type { Problem } from '../shared/checks'
import type { ConsoleEntry, PreviewCommand, PreviewPageMessage, PreviewTarget } from '../shared/preview'
import { PREVIEW_MESSAGE_TAG } from '../shared/preview'

// 此檔的網址為 /@fs/<repo>/editor/preview/bridge.ts，由此取得 repo 的根目錄
const repoRoot = decodeURIComponent(new URL(import.meta.url).pathname)
  .replace(/^\/@fs/, '')
  .replace(/\/editor\/preview\/bridge\.ts$/, '')

function format (value: unknown): string {
  if (typeof value === 'string') {
    return value
  }
  if (value instanceof Error) {
    return value.stack ?? value.message
  }
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

function post (message: PreviewPageMessage): void {
  if (window.parent !== window) {
    window.parent.postMessage(message, '*')
  }
}

function send (level: ConsoleEntry['level'], values: unknown[]): void {
  post({ tag: PREVIEW_MESSAGE_TAG, kind: 'console', level, text: values.map(value => format(value)).join(' ') })
}

// repo 中的檔案改為相對路徑。去掉網址的查詢字串
function problemPath (file: string | undefined): string | null {
  if (!file) {
    return null
  }
  const clean = file.replace(/\?.*$/, '')
  return clean.startsWith(`${repoRoot}/`) ? clean.slice(repoRoot.length + 1) : clean
}

for (const level of ['warn', 'error'] as const) {
  const original = console[level].bind(console)
  console[level] = (...values: unknown[]) => {
    original(...values)
    send(level, values)
  }
}

// ResizeObserver 延後通知的提示不轉送
const RESIZE_OBSERVER_NOTICE = /^ResizeObserver loop/

window.addEventListener('error', event => {
  if (!event.error && RESIZE_OBSERVER_NOTICE.test(event.message)) {
    return
  }
  send('error', [event.error ?? event.message])
})
window.addEventListener('unhandledrejection', event => send('error', ['未處理的 Promise 錯誤：', event.reason]))

import.meta.hot?.on('vite:error', payload => {
  const { message, id, frame, plugin, loc } = payload.err
  const problem: Problem = {
    source: 'vite',
    path: problemPath(loc?.file ?? id),
    position: loc ? { line: loc.line, column: loc.column } : null,
    severity: 'error',
    message: [message, frame].filter(Boolean).join('\n'),
    code: plugin ?? null,
  }
  post({ tag: PREVIEW_MESSAGE_TAG, kind: 'vite-error', problem })
})

// 頁面載入或熱更新時，上一個錯誤已消除。載入時發生的錯誤於此之後才送達
post({ tag: PREVIEW_MESSAGE_TAG, kind: 'vite-error', problem: null })
import.meta.hot?.on('vite:beforeUpdate', () => post({ tag: PREVIEW_MESSAGE_TAG, kind: 'vite-error', problem: null }))

// App 的 router 與表的 store，只取用到的部分
interface AppRouter {
  currentRoute: { value: { path: string, params: Record<string, unknown>, matched: { path: string }[] } }
  resolve: (path: string) => { matched: unknown[] }
  push: (path: string) => Promise<unknown>
  isReady: () => Promise<void>
}
interface AppTables {
  rows: Record<string, { id: string }[] | undefined>
  ensureLoaded: (table: string) => Promise<void>
}

// 網址須直接寫在 import() 中。以變數傳入時 Vite 加上 ?import，取得的是另一份模組，不是 App 使用的 router
async function appRouter (): Promise<AppRouter> {
  // @ts-expect-error 網址相對於 vue-build 的根目錄，由 Vite 解析
  const module = await import('/src/router/index.ts') as { default: AppRouter }
  return module.default
}

// 這張表的一列的 id：沿用預覽目前所在的列，否則取快取中的第一列。讀取失敗時為 null
async function rowIdOf (router: AppRouter, table: string): Promise<string | null> {
  const route = router.currentRoute.value
  const id = route.params.id
  if (typeof id === 'string' && route.matched.at(-1)?.path.startsWith(`/${table}/:id`)) {
    return id
  }
  try {
    // @ts-expect-error 網址相對於 vue-build 的根目錄，由 Vite 解析
    const module = await import('/src/stores/tables/index.ts') as { useTablesStore: () => AppTables }
    const tables = module.useTablesStore()
    await tables.ensureLoaded(table)
    return tables.rows[table]?.[0]?.id ?? null
  } catch {
    return null
  }
}

// 路由尚未更新時記下網址，預覽重新載入後再前往。只保留數秒
const PENDING_KEY = 'vue-sheet-preview:pending-page'
const PENDING_LIFETIME = 5000

// App 掛載、第一次導覽完成之後才換頁
async function openPage (target: PreviewTarget): Promise<void> {
  const router = await appRouter()
  await router.isReady()
  let path: string
  if (target.kind === 'route') {
    path = target.route
  } else {
    const id = await rowIdOf(router, target.table)
    // 沒有任何列時改為這張表的預設頁
    path = id === null ? `/${target.table}` : `/${target.table}/${encodeURIComponent(id)}${target.suffix}`
  }
  if (router.resolve(path).matched.length === 0) {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ path, time: Date.now() }))
    return
  }
  if (router.currentRoute.value.path !== path) {
    await router.push(path)
  }
}

async function openPendingPage (): Promise<void> {
  const saved = sessionStorage.getItem(PENDING_KEY)
  if (saved === null) {
    return
  }
  sessionStorage.removeItem(PENDING_KEY)
  const { path, time } = JSON.parse(saved) as { path: string, time: number }
  if (Date.now() - time > PENDING_LIFETIME) {
    return
  }
  const router = await appRouter()
  await router.isReady()
  if (router.resolve(path).matched.length > 0) {
    await router.push(path)
  }
}

window.addEventListener('message', (event: MessageEvent<PreviewCommand | undefined>) => {
  if (event.source !== window.parent || event.data?.tag !== PREVIEW_MESSAGE_TAG) {
    return
  }
  if (event.data.kind === 'reload') {
    window.location.reload()
  } else {
    void openPage(event.data.target)
  }
})

void openPendingPage()
