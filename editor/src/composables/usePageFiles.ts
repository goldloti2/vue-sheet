import type { NewPageRequest, NewPageResult, PageDeletion } from '../../shared/pageFiles'
import { createPage, deletePage } from '@/api'
import { useCleanCheck } from '@/composables/useCleanCheck'
import { useFilesStore } from '@/stores/files'
import { usePreviewStore } from '@/stores/preview'
import { NAVIGATION_FILE } from '../../shared/navigationForm'
import { detailPageFileOf } from '../../shared/pageFiles'
import { schemaFileOf } from '../../shared/tableFiles'
import { actionsFileOf } from '../../shared/tableKeys'

// 新增頁面時讀取或修改的檔案：列出的表（展開頁為子表）、展開頁的父表與詳細頁、詳細頁的各子表。頁籤頁只有依欄位分頁籤時有列出的表
function readFilesOf (request: NewPageRequest): string[] {
  if (request.kind === 'tabs') {
    const { source } = request
    return source.kind === 'column' ? [schemaFileOf(source.table), actionsFileOf(source.table)] : []
  }
  const listed = request.kind === 'child' ? request.child : request.table
  const parent = request.kind === 'child' ? [schemaFileOf(request.table), ...request.insert ? [detailPageFileOf(request.table)] : []] : []
  const children = request.kind === 'detail' ? request.children.flatMap(block => [schemaFileOf(block.child), actionsFileOf(block.child)]) : []
  return [schemaFileOf(listed), actionsFileOf(listed), ...parent, ...children]
}

// 新增與刪除頁面立即寫入。讀取或修改的檔案有未儲存的修改時不執行。建立後依設定在預覽中開啟
export function usePageFiles () {
  const files = useFilesStore()
  const preview = usePreviewStore()
  const { checkClean } = useCleanCheck()

  /** 建立成功時開啟新頁面，回傳 true */
  async function create (request: NewPageRequest): Promise<boolean> {
    if (!checkClean(readFilesOf(request), '新增頁面')) {
      return false
    }
    let result: NewPageResult
    try {
      result = await createPage(request)
    } catch (error) {
      files.message = (error as Error).message
      return false
    }
    await files.open(result.created[0]!)
    if (result.notice !== null) {
      files.message = result.notice
    }
    if (preview.openCreatedPages) {
      preview.openPage(result.created[0]!)
    }
    return true
  }

  /** 刪除頁面，並修改小視窗列出的子表區塊、頁籤與導覽項目。成功時回傳 true */
  async function remove (deletion: PageDeletion): Promise<boolean> {
    if (!checkClean([deletion.path, ...deletion.removals.map(item => item.file), NAVIGATION_FILE], '刪除頁面')) {
      return false
    }
    try {
      await deletePage(deletion.path)
    } catch (error) {
      files.message = (error as Error).message
      return false
    }
    return true
  }

  return { create, remove }
}
