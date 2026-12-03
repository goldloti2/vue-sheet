// 由框架的範本建立專案的檔案：範本的複製與修改，以及檔案的寫入
import type { Formatter } from './files.ts'
import type { TypeScript } from './vueBuild.ts'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { literalText } from '../shared/schema.ts'
import { readProjectFile, writeProjectFile } from './files.ts'
import { SchemaEditError } from './schema/schemaEdits.ts'

// 框架的範本，只讀取
const TEMPLATE_DIR = 'vue-build/template'

export interface ProjectTools {
  ts: TypeScript
  /** repo 的根目錄 */
  root: string
  format: Formatter
}

export function pascalCase (key: string): string {
  return key.charAt(0).toUpperCase() + key.slice(1)
}

// 刪除開頭「複製到」的註解。.ts 至第一個只有 // 的行，.vue 為開頭的 HTML 註解
function removeHeader (text: string): string {
  if (text.startsWith('<!--')) {
    const end = text.indexOf('-->')
    return text.slice(0, end).includes('複製到') ? text.slice(end + '-->'.length).trimStart() : text
  }
  const lines = text.split('\n')
  if (!lines[0]?.startsWith('// 複製到')) {
    return text
  }
  const blank = lines.findIndex(line => line.trim() === '//')
  return lines.slice(blank === -1 ? 1 : blank + 1).join('\n')
}

/** 複製範本：刪除開頭的註解，並取代表的佔位字串 */
export function fromTemplate (text: string, key: string): string {
  return removeHeader(text).replaceAll('__table__', key).replaceAll('__Table__', pascalCase(key))
}

/** 讀取範本。file 為 template/ 中的路徑 */
export function readTemplate (root: string, file: string): Promise<string> {
  return readFile(path.join(root, TEMPLATE_DIR, file), 'utf8')
}

/** 取代範本的一處。找不到時拋出錯誤 */
export function replaceOnce (text: string, pattern: RegExp, replace: (...groups: string[]) => string): string {
  if (!pattern.test(text)) {
    throw new SchemaEditError(`範本中找不到 ${pattern.source}。`)
  }
  return text.replace(pattern, (...groups: string[]) => replace(...groups))
}

/** 寫入 <route> 的標題 */
export function titleText (text: string, title: string): string {
  return replaceOnce(text, /(\{ meta: \{ title: )'[^']*'/, (_all, before) => before + literalText(title))
}

/** 引用畫面沒有網址，刪除整段 <route>。其他頁面寫入標題 */
export function routeText (text: string, reference: boolean, title: string): string {
  return reference ? replaceOnce(text, /^<route[^>]*>[\s\S]*?<\/route>\n+/m, () => '') : titleText(text, title)
}

/** <route> 中的 title。沒有時為 null */
export function routeTitleOf (text: string): string | null {
  const route = /<route[^>]*>([\s\S]*?)<\/route>/.exec(text)?.[1]
  return route === undefined ? null : /\btitle:\s*(['"])(.*?)\1/.exec(route)?.[2] ?? null
}

export async function readRequired (root: string, filePath: string) {
  const file = await readProjectFile(root, filePath)
  if (!file) {
    throw new SchemaEditError(`找不到 ${filePath}。`)
  }
  return file
}

export async function writeOrFail (tools: ProjectTools, filePath: string, text: string, baseHash: string | null): Promise<void> {
  const result = await writeProjectFile(tools.root, filePath, text, baseHash, tools.format)
  if (!result.ok) {
    throw new SchemaEditError(`${filePath} 已在別處修改，沒有寫入。`)
  }
}
