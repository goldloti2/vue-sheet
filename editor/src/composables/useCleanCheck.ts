import { useFilesStore } from '@/stores/files'

// 立即寫入的操作所用：所涉及的檔案有未儲存的修改時，以提示列出
export function useCleanCheck () {
  const files = useFilesStore()

  /** 沒有未儲存的修改時回傳 true。action 為操作的名稱 */
  function checkClean (paths: readonly string[], action: string): boolean {
    const dirty = paths.filter(path => files.dirtyPaths.has(path))
    if (dirty.length > 0) {
      files.message = `下列檔案有未儲存的修改。請先儲存或放棄修改，再${action}：${dirty.map(path => files.locationOf(path)).join('、')}`
      return false
    }
    return true
  }

  return { checkClean }
}
