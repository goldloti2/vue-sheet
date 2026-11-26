import { shallowRef } from 'vue'

// 新增頁面的對話框，由導覽開啟，置於版面中
const newPageOpen = shallowRef(false)

export function usePageDialogs () {
  return { newPageOpen }
}
