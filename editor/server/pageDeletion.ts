// 刪除頁面：移除匯入此頁的子表區塊、頁籤與連到此頁的導覽項目，列出其他匯入此頁的檔案，立即寫入
import type { DeletePageResult, PageDeletion } from '../shared/pageFiles.ts'
import type { PageTools } from './pages.ts'
import { rm } from 'node:fs/promises'
import { NAVIGATION_FILE, pageRoutes } from '../shared/navigationForm.ts'
import { isDeletablePage } from '../shared/pageFiles.ts'
import { removeChildList } from './childListEdits.ts'
import { readProjectFile } from './files.ts'
import { readImporters } from './imports.ts'
import { removeNavLinks } from './navigationForm.ts'
import { absolutePath, listProjectFiles } from './projectFiles.ts'
import { SchemaEditError } from './schema/schemaEdits.ts'
import { removeEmptyFolders } from './tables.ts'
import { removeTab } from './tabPages.ts'
import { writeOrFail } from './templates.ts'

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
  const { root } = tools
  if (!isDeletablePage(page)) {
    throw new SchemaEditError(`不能刪除 ${page}。`)
  }
  const paths = await listProjectFiles(root)
  if (!paths.includes(page)) {
    throw new SchemaEditError(`找不到 ${page}。`)
  }
  const deletion: PageDeletion = { path: page, removals: [], importers: [] }
  const writes: DeletionWork['writes'] = []
  for (const { file, text, hash, specifiers } of await readImporters(tools, page, paths)) {
    const removal = specifiers.length === 1 && file.endsWith('.vue') ? removalOf(tools, text, specifiers[0]!) : null
    if (removal) {
      deletion.removals.push({ file, kind: removal.kind, titles: removal.titles })
      writes.push({ file, text: removal.text, hash })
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
