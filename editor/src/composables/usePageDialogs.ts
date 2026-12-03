import type { TabOrigin } from '../../shared/pageFiles'
import { shallowRef } from 'vue'

// 新增頁面與刪除頁面的對話框，由導覽與工具列開啟，置於版面中
const newPageOpen = shallowRef(false)
// 加入頁籤頁時的原頁。由導覽新增頁面時為 null
const newPageOrigin = shallowRef<TabOrigin | null>(null)
// 刪除中的頁面的路徑
const deletingPage = shallowRef<string | null>(null)

export function usePageDialogs () {
  return { newPageOpen, newPageOrigin, deletingPage }
}
