import type { NewPageRequest, NewPageResult } from '../../shared/pageFiles'
import { createPage } from '@/api'
import { useCleanCheck } from '@/composables/useCleanCheck'
import { useFilesStore } from '@/stores/files'
import { usePreviewStore } from '@/stores/preview'
import { schemaFileOf } from '../../shared/tableFiles'
import { actionsFileOf } from '../../shared/tableKeys'

// 新增頁面立即寫入。讀取的 schema 檔或動作檔有未儲存的修改時不執行。建立後依設定在預覽中開啟
export function usePageFiles () {
  const files = useFilesStore()
  const preview = usePreviewStore()
  const { checkClean } = useCleanCheck()

  /** 建立成功時開啟新頁面，回傳 true */
  async function create (request: NewPageRequest): Promise<boolean> {
    if (!checkClean([schemaFileOf(request.table), actionsFileOf(request.table)], '新增頁面')) {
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
    if (preview.openCreatedPages) {
      preview.openPage(result.created[0]!)
    }
    return true
  }

  return { create }
}
