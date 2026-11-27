<script lang="ts" setup>
  import type { NewPageRequest, PageFolder, PageKind, ViewLayout, ViewSelection } from '../../../shared/pageFiles'
  import { computed, shallowRef, watch } from 'vue'
  import { usePageFiles } from '@/composables/usePageFiles'
  import { useFilesStore } from '@/stores/files'
  import { routeOfPage } from '../../../shared/navigationForm'
  import { changeLayout, defaultPageName, defaultPageTitle, defaultView, pageFileOf, pageNameError, VIEW_LAYOUTS, viewError } from '../../../shared/pageFiles'
  import ViewPositionFields from './ViewPositionFields.vue'

  const open = defineModel<boolean>({ required: true })

  defineProps<{
    /** 檔案區的寬度，小視窗至多與它同寬 */
    maxWidth: number
  }>()

  const files = useFilesStore()
  const pages = usePageFiles()

  // 類型：列表的版面，或詳細頁（header）
  const layout = shallowRef<ViewLayout>('list')
  const table = shallowRef<string | null>(null)
  const name = shallowRef('')
  const reference = shallowRef(false)
  const title = shallowRef('')
  // 使用者修改過標題之前，標題跟隨所選的表與類型
  const titleEdited = shallowRef(false)
  // 詳細頁是否有標頭
  const hasHeader = shallowRef(true)
  // 示意圖的各位置：列表為所選的版面，詳細頁為標頭
  const view = shallowRef<ViewSelection>({})
  const saving = shallowRef(false)

  // 開啟時清空上次的輸入
  watch(open, value => {
    if (value) {
      layout.value = 'list'
      table.value = null
      name.value = ''
      reference.value = false
      title.value = ''
      titleEdited.value = false
      hasHeader.value = true
      view.value = {}
      saving.value = false
    }
  })

  const layouts = Object.entries(VIEW_LAYOUTS).map(([value, { title }]) => ({ value, title }))
  const tables = computed(() => files.tableOrder.filter(key => files.tables[key]).map(key => ({
    value: key,
    title: files.tables[key]!.label ?? key,
    props: { subtitle: key },
  })))
  const summary = computed(() => table.value === null ? null : files.tables[table.value] ?? null)

  const kind = computed<PageKind>(() => layout.value === 'header' ? 'detail' : 'list')
  const folder = computed<PageFolder>(() => {
    if (kind.value === 'detail') {
      return 'row'
    }
    return reference.value ? 'reference' : 'table'
  })
  const showSketch = computed(() => kind.value === 'list' || hasHeader.value)

  // 檔名與未修改過的標題改為目前的表與類型的預設值
  function applyNameDefaults (key: string): void {
    name.value = defaultPageName(key, folder.value, files.paths)
    if (!titleEdited.value) {
      title.value = defaultPageTitle(kind.value, summary.value?.label ?? key)
    }
  }

  // 換表時，檔名、標題與各位置改為此表的預設值
  function selectTable (key: string): void {
    table.value = key
    applyNameDefaults(key)
    if (summary.value) {
      view.value = defaultView(layout.value, summary.value)
    }
  }

  // 保留兩個類型都有的位置。列表與詳細頁互換時，檔名與標題也改為預設值
  function selectLayout (value: ViewLayout): void {
    const before = kind.value
    layout.value = value
    if (table.value === null || !summary.value) {
      return
    }
    view.value = changeLayout(view.value, value, summary.value)
    if (kind.value !== before) {
      applyNameDefaults(table.value)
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
      name.value = defaultPageName(table.value, folder.value, files.paths)
    }
  }

  function selectHeader (value: boolean | null): void {
    hasHeader.value = value === true
  }

  // 建立中不檢查：新頁面寫入後，檔案已在 paths 中
  const nameError = computed(() => table.value === null || name.value === '' || saving.value
    ? null
    : pageNameError(table.value, name.value, folder.value, files.paths))
  // 沒有錯誤時，於檔名下方顯示網址。引用畫面沒有網址，改為顯示路徑
  const nameHint = computed(() => {
    if (table.value === null || name.value === '' || nameError.value !== null) {
      return ''
    }
    if (folder.value === 'row') {
      return `/${table.value}/:id${name.value === 'index' ? '' : `/${name.value}`}`
    }
    return reference.value ? `_ref/${name.value}.vue` : routeOfPage(pageFileOf(table.value, name.value, 'table')) ?? ''
  })
  const valid = computed(() => summary.value !== null
    && name.value !== ''
    && nameError.value === null
    && (folder.value === 'reference' || title.value.trim() !== '')
    && (!showSketch.value || viewError(layout.value, view.value, summary.value) === null))

  function requestOf (key: string): NewPageRequest {
    const base = { table: key, name: name.value }
    const value = layout.value
    if (value === 'header') {
      return { ...base, kind: 'detail', title: title.value.trim(), header: hasHeader.value ? view.value : null }
    }
    return {
      ...base,
      kind: 'list',
      reference: reference.value,
      title: reference.value ? '' : title.value.trim(),
      layout: value,
      view: view.value,
    }
  }

  async function submit (): Promise<void> {
    if (!valid.value || saving.value || table.value === null) {
      return
    }
    saving.value = true
    const created = await pages.create(requestOf(table.value))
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
            hide-details="auto"
            :hint="nameHint"
            label="檔名"
            persistent-hint
            :prefix="kind === 'detail' ? '[id]/' : undefined"
            variant="outlined"
            @keydown.enter="submit"
          />

          <v-select
            class="new-page-dialog__layout"
            density="compact"
            :disabled="saving"
            hide-details
            :items="layouts"
            label="類型"
            :model-value="layout"
            variant="outlined"
            @update:model-value="selectLayout"
          />

          <v-text-field
            v-if="folder !== 'reference'"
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
            v-if="kind === 'list'"
            density="compact"
            :disabled="saving"
            hide-details
            label="引用畫面（沒有網址）"
            :model-value="reference"
            @update:model-value="selectReference"
          />

          <v-checkbox
            v-else
            density="compact"
            :disabled="saving"
            hide-details
            label="標頭"
            :model-value="hasHeader"
            @update:model-value="selectHeader"
          />

          <template v-if="showSketch">
            <!-- 頁面的設定與各位置的欄位之間。v-divider 的文字只能置中，靠左須自行排列 -->
            <div class="new-page-dialog__section">
              <span class="new-page-dialog__section-label text-body-small text-medium-emphasis">版面配置</span>
              <v-divider />
            </div>

            <ViewPositionFields
              v-model:view="view"
              :disabled="saving"
              :layout="layout"
              :summary="summary"
            />
          </template>
        </template>

        <p class="text-body-small text-medium-emphasis">{{ kind === 'list' ? '建立後立即寫入。入口須在「導覽」中加入。' : '建立後立即寫入。' }}</p>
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

.new-page-dialog__section {
  display: flex;
  align-items: center;
  gap: 8px;
}

.new-page-dialog__section-label {
  flex: none;
  white-space: nowrap;
}

.new-page-dialog__layout {
  width: 25%;
  flex: none;
}

.new-page-dialog__code :deep(input) {
  font-family: monospace;
}
</style>
