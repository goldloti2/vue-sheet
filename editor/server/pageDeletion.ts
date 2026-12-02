// 刪除頁面：移除匯入此頁的子表區塊、頁籤與連到此頁的導覽項目，列出其他匯入此頁的檔案，立即寫入
import type { DeletePageResult, PageDeletion } from '../shared/pageFiles.ts'
import type { PageTools } from './pages.ts'
import type { TypeScript } from './vueBuild.ts'
import type TS from 'typescript'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import { NAVIGATION_FILE, pageRoutes } from '../shared/navigationForm.ts'
import { isDeletablePage } from '../shared/pageFiles.ts'
import { removeChildList } from './childListEdits.ts'
import { readProjectFile } from './files.ts'
import { removeNavLinks } from './navigationForm.ts'
import { absolutePath, listProjectFiles } from './projectFiles.ts'
import { SchemaEditError } from './schema/schemaEdits.ts'
import { removeEmptyFolders } from './tables.ts'
import { removeTab } from './tabPages.ts'
import { writeOrFail } from './templates.ts'

const SRC_DIR = 'vue-build/src/'

/** 匯入的路徑對應的檔案。@/ 與相對路徑以外為 null */
export function resolveImport (from: string, specifier: string): string | null {
  if (specifier.startsWith('@/')) {
    return `${SRC_DIR}${specifier.slice('@/'.length)}`
  }
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return path.posix.join(path.posix.dirname(from), specifier)
  }
  return null
}

// 程式中 import、export from 與 import() 的路徑
function importSpecifiers (ts: TypeScript, code: string): string[] {
  const source = ts.createSourceFile('file.ts', code, ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const visit = (node: TS.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      found.push(node.moduleSpecifier.text)
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      found.push(node.arguments[0].text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

// 檔案中的程式：.vue 為 <script> 與 <script setup>
function scriptsOf ({ sfc }: PageTools, file: string, text: string): string[] {
  if (!file.endsWith('.vue')) {
    return [text]
  }
  const { descriptor } = sfc.parse(text)
  return [descriptor.script?.content, descriptor.scriptSetup?.content].filter(content => content !== undefined)
}

interface DeletionWork {
  deletion: PageDeletion
  /** 移除子表區塊後的內容 */
  writes: { file: string, text: string, hash: string }[]
}

// 移除以 specifier 匯入的子表區塊或頁籤。兩者皆不能移除時為 null
function removalOf ({ sfc, ts }: PageTools, text: string, specifier: string): { kind: 'child' | 'tab', text: string, titles: string[] } | null {
  const child = removeChildList(sfc, ts, text, specifier)
  if (child.ok) {
    return { kind: 'child', text: child.text, titles: child.titles }
  }
  const tab = removeTab(sfc, ts, text, specifier)
  return tab.ok ? { kind: 'tab', text: tab.text, titles: tab.titles } : null
}

// 先算出全部的修改。不能刪除時拋出錯誤
async function prepare (tools: PageTools, page: string): Promise<DeletionWork> {
  const { ts, root } = tools
  if (!isDeletablePage(page)) {
    throw new SchemaEditError(`不能刪除 ${page}。`)
  }
  const paths = await listProjectFiles(root)
  if (!paths.includes(page)) {
    throw new SchemaEditError(`找不到 ${page}。`)
  }
  const deletion: PageDeletion = { path: page, removals: [], importers: [] }
  const writes: DeletionWork['writes'] = []
  const candidates = paths.filter(file => file !== page && file.startsWith(SRC_DIR) && /\.(?:vue|ts)$/.test(file))
  for (const file of candidates) {
    const content = await readProjectFile(root, file)
    if (content === null) {
      continue
    }
    const specifiers = scriptsOf(tools, file, content.text).flatMap(code => importSpecifiers(ts, code)).filter(specifier => resolveImport(file, specifier) === page)
    if (specifiers.length === 0) {
      continue
    }
    const removal = specifiers.length === 1 && file.endsWith('.vue') ? removalOf(tools, content.text, specifiers[0]!) : null
    if (removal) {
      deletion.removals.push({ file, kind: removal.kind, titles: removal.titles })
      writes.push({ file, text: removal.text, hash: content.hash })
    } else {
      deletion.importers.push(file)
    }
  }
  return { deletion, writes }
}

/** 刪除頁面時一併修改與須自行修改的檔案 */
export async function planPageDeletion (tools: PageTools, page: string): Promise<PageDeletion> {
  return (await prepare(tools, page)).deletion
}

/** 刪除頁面，移除子表區塊、頁籤與導覽項目，再刪除變空的資料夾 */
export async function deletePage (tools: PageTools, page: string): Promise<DeletePageResult> {
  const { ts, root } = tools
  const { writes } = await prepare(tools, page)
  const navigation = await readProjectFile(root, NAVIGATION_FILE)
  const navigationText = navigation === null ? null : removeNavLinks(ts, navigation.text, pageRoutes([page]))

  for (const write of writes) {
    await writeOrFail(tools, write.file, write.text, write.hash)
  }
  const edited = writes.map(write => write.file)
  if (navigation !== null && navigationText !== null && navigationText !== navigation.text) {
    await writeOrFail(tools, NAVIGATION_FILE, navigationText, navigation.hash)
    edited.push(NAVIGATION_FILE)
  }
  await rm(absolutePath(root, page), { force: true })
  await removeEmptyFolders(root, [page])
  return { deleted: page, edited }
}
