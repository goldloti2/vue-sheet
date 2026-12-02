import type { TabCandidate } from '../../shared/tabPages'
import { shallowRef } from 'vue'
import { fetchTabCandidates } from '@/api'
import { useFilesStore } from '@/stores/files'

/** 可以作為頁籤的現有頁面。每次呼叫重新讀取，載入前為 null */
export function useTabCandidates () {
  const files = useFilesStore()
  const candidates = shallowRef<TabCandidate[] | null>(null)
  fetchTabCandidates().then(result => {
    candidates.value = result
  }).catch(error => {
    candidates.value = []
    files.message = (error as Error).message
  })
  return candidates
}
