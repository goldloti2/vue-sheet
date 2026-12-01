import type { SchemaTypes } from '../../shared/schema'
import type { ShallowRef } from 'vue'
import { shallowRef } from 'vue'
import { fetchSchemaTypes } from '@/api'
import { useFilesStore } from '@/stores/files'

let typesRequest: Promise<SchemaTypes> | null = null

/** types.ts 中表單所需的型別與色值。全編輯器只取得一次，失敗時下次呼叫再取得 */
export function useSchemaTypes (): Readonly<ShallowRef<SchemaTypes | null>> {
  const files = useFilesStore()
  const types = shallowRef<SchemaTypes | null>(null)
  typesRequest ??= fetchSchemaTypes()
  typesRequest.then(result => {
    types.value = result
  }).catch(error => {
    typesRequest = null
    files.message = (error as Error).message
  })
  return types
}
