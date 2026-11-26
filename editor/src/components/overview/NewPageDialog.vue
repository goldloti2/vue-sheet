<script lang="ts" setup>
  import type { ListLayout, ViewSelection } from '../../../shared/pageFiles'
  import { computed, shallowRef, watch } from 'vue'
  import { usePageFiles } from '@/composables/usePageFiles'
  import { useFilesStore } from '@/stores/files'
  import { routeOfPage } from '../../../shared/navigationForm'
  import { defaultPageName, defaultView, pageFileOf, pageNameError, viewError } from '../../../shared/pageFiles'
  import ViewPositionFields from './ViewPositionFields.vue'

  const open = defineModel<boolean>({ required: true })

  defineProps<{
    /** 檔案區的寬度，小視窗至多與它同寬 */
    maxWidth: number
  }>()

  const files = useFilesStore()
  const pages = usePageFiles()

  const table = shallowRef<string | null>(null)
  const name = shallowRef('')
  const reference = shallowRef(false)
  const title = shallowRef('')
  // 使用者修改過標題之前，標題跟隨所選的表
  const titleEdited = shallowRef(false)
  const layout = shallowRef<ListLayout>('list')
  const view = shallowRef<ViewSelection>({})
  const saving = shallowRef(false)

  // 開啟時清空上次的輸入
  watch(open, value => {
    if (value) {
      table.value = null
      name.value = ''
      reference.value = false
      title.value = ''
      titleEdited.value = false
      layout.value = 'list'
      view.value = {}
      saving.value = false
    }
  })

  const tables = computed(() => files.tableOrder.filter(key => files.tables[key]).map(key => ({
    value: key,
    title: files.tables[key]!.label ?? key,
    props: { subtitle: key },
  })))
  const summary = computed(() => table.value === null ? null : files.tables[table.value] ?? null)

  // 換表時，檔名、標題與各位置改為此表的預設值
  function selectTable (key: string): void {
    table.value = key
    name.value = defaultPageName(key, reference.value, files.paths)
    if (summary.value) {
      view.value = defaultView(layout.value, summary.value)
      if (!titleEdited.value) {
        title.value = summary.value.label ?? key
      }
    }
  }

  function editTitle (value: string): void {
    title.value = value
    titleEdited.value = true
  }

  // 切換時檔名改為該情況的預設值
  function selectReference (value: boolean | null): void {
    reference.value = value === true
    if (table.value !== null) {
      name.value = defaultPageName(table.value, reference.value, files.paths)
    }
  }

  // 建立中不檢查：新頁面寫入後，檔案已在 paths 中
  const nameError = computed(() => table.value === null || name.value === '' || saving.value
    ? null
    : pageNameError(table.value, name.value, reference.value, files.paths))
  // 沒有錯誤時，於檔名下方顯示網址。引用畫面沒有網址，改為顯示路徑
  const nameHint = computed(() => {
    if (table.value === null || name.value === '' || nameError.value !== null) {
      return ''
    }
    return reference.value ? `_ref/${name.value}.vue` : routeOfPage(pageFileOf(table.value, name.value, false)) ?? ''
  })
  const valid = computed(() => summary.value !== null
    && name.value !== ''
    && nameError.value === null
    && (reference.value || title.value.trim() !== '')
    && viewError(layout.value, view.value, summary.value) === null)

  async function submit (): Promise<void> {
    if (!valid.value || saving.value || table.value === null) {
      return
    }
    saving.value = true
    const created = await pages.create({
      table: table.value,
      name: name.value,
      reference: reference.value,
      title: reference.value ? '' : title.value.trim(),
      layout: layout.value,
      view: view.value,
    })
    // 建立成功時維持建立中直到關閉，小視窗淡出時內容不變
    if (created) {
      open.value = false
    } else {
      saving.value = false
    }
  }
</script>

<template>
  <v-dialog v-model="open" :max-width="maxWidth" :persistent="saving" scrollable>
    <v-card class="editor-compact-inputs" title="新增頁面">
      <!-- 可捲動的內容區裁掉超出上緣的部分，上方須留空間給第一個欄位的浮動標籤 -->
      <v-card-text class="new-page-dialog__fields pt-2">
        <v-select
          density="compact"
          :disabled="saving"
          hide-details
          :items="tables"
          label="表"
          :model-value="table"
          variant="outlined"
          @update:model-value="selectTable"
        />

        <template v-if="summary">
          <v-text-field
            v-model="name"
            autocomplete="off"
            class="new-page-dialog__code"
            density="compact"
            :disabled="saving"
            :error-messages="nameError ?? undefined"
            :hint="nameHint"
            label="檔名"
            persistent-hint
            variant="outlined"
            @keydown.enter="submit"
          />

          <v-text-field
            v-if="!reference"
            autocomplete="off"
            density="compact"
            :disabled="saving"
            hide-details
            label="標題"
            :model-value="title"
            variant="outlined"
            @keydown.enter="submit"
            @update:model-value="editTitle"
          />

          <v-checkbox
            density="compact"
            :disabled="saving"
            hide-details
            label="引用畫面（沒有網址）"
            :model-value="reference"
            @update:model-value="selectReference"
          />

          <!-- 檔案的設定與版面的設定之間 -->
          <v-divider />

          <ViewPositionFields
            v-model:layout="layout"
            v-model:view="view"
            :disabled="saving"
            :summary="summary"
          />
        </template>

        <p class="text-body-small text-medium-emphasis">建立後立即寫入。入口須在「導覽」中加入。</p>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn :disabled="saving" text="取消" @click="open = false" />

        <v-btn
          color="primary"
          :disabled="!valid"
          :loading="saving"
          text="新增"
          @click="submit"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.new-page-dialog__fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.new-page-dialog__code :deep(input) {
  font-family: monospace;
}
</style>
