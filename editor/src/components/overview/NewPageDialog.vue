<script lang="ts" setup>
  import type { ChildRelation, NewPageRequest, PageFolder, PageKind, ViewLayout, ViewSelection } from '../../../shared/pageFiles'
  import { computed, shallowRef, watch } from 'vue'
  import { usePageFiles } from '@/composables/usePageFiles'
  import { useFilesStore } from '@/stores/files'
  import { routeOfPage } from '../../../shared/navigationForm'
  import {
    changeLayout,
    childPageNameError,
    childRelationsOf,
    defaultChildPageName,
    defaultPageName,
    defaultPageTitle,
    defaultView,
    detailPageFileOf,
    pageFileOf,
    pageNameError,
    VIEW_LAYOUTS,
    viewError,
  } from '../../../shared/pageFiles'
  import ViewPositionFields from './ViewPositionFields.vue'

  const open = defineModel<boolean>({ required: true })

  defineProps<{
    /** 檔案區的寬度，小視窗至多與它同寬 */
    maxWidth: number
  }>()

  const files = useFilesStore()
  const pages = usePageFiles()

  // 類型：列表與展開頁的版面，或詳細頁（header）
  const type = shallowRef<ViewLayout>('list')
  // 是否為子表的展開頁
  const expanded = shallowRef(false)
  const table = shallowRef<string | null>(null)
  const name = shallowRef('')
  const reference = shallowRef(false)
  const title = shallowRef('')
  // 使用者修改過標題之前，標題跟隨所選的表與類型
  const titleEdited = shallowRef(false)
  // 詳細頁是否有標頭
  const hasHeader = shallowRef(true)
  // 展開頁的子表，以及是否在詳細頁加入子表區塊
  const relation = shallowRef<ChildRelation | null>(null)
  const insert = shallowRef(true)
  // 示意圖的各位置：列表為所選的版面，詳細頁為標頭，展開頁為子表的版面
  const view = shallowRef<ViewSelection>({})
  const saving = shallowRef(false)

  // 開啟時清空上次的輸入
  watch(open, value => {
    if (value) {
      type.value = 'list'
      expanded.value = false
      table.value = null
      name.value = ''
      reference.value = false
      title.value = ''
      titleEdited.value = false
      hasHeader.value = true
      relation.value = null
      insert.value = true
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

  // 指向所選的表的 ref 欄位。沒有時「展開頁」停用
  const relations = computed(() => table.value === null ? [] : childRelationsOf(table.value, files.tables, files.tableOrder))
  const relationKey = (item: ChildRelation) => `${item.child}.${item.ref}`
  const relationItems = computed(() => relations.value.map(item => ({ value: relationKey(item), title: item.title })))
  // 展開頁沒有詳細頁的類型
  const types = computed(() => Object.entries(VIEW_LAYOUTS).map(([value, { title }]) => ({
    value,
    title,
    props: { disabled: expanded.value && value === 'header' },
  })))

  const kind = computed<PageKind>(() => {
    if (expanded.value) {
      return 'child'
    }
    return type.value === 'header' ? 'detail' : 'list'
  })
  const folder = computed<PageFolder>(() => {
    if (kind.value !== 'list') {
      return 'row'
    }
    return reference.value ? 'reference' : 'table'
  })
  // 示意圖的欄位所屬的表。展開頁為子表
  const sketchSummary = computed(() => kind.value === 'child' ? (relation.value ? files.tables[relation.value.child] ?? null : null) : summary.value)
  const showSketch = computed(() => kind.value !== 'detail' || hasHeader.value)
  const hasDetail = computed(() => table.value !== null && files.paths.includes(detailPageFileOf(table.value)))

  // 檔名與未修改過的標題改為目前的表與類型的預設值。展開頁以子表為準
  function applyNameDefaults (key: string): void {
    if (kind.value === 'child') {
      const child = relation.value?.child
      name.value = child === undefined ? '' : defaultChildPageName(key, child, files.paths)
      if (!titleEdited.value) {
        title.value = child === undefined ? '' : defaultPageTitle('child', files.tables[child]?.label ?? child)
      }
      return
    }
    name.value = defaultPageName(key, folder.value, files.paths)
    if (!titleEdited.value) {
      title.value = defaultPageTitle(kind.value, summary.value?.label ?? key)
    }
  }

  function resetView (): void {
    view.value = sketchSummary.value ? defaultView(type.value, sketchSummary.value) : {}
  }

  // 換表時，檔名、標題與各位置改為此表的預設值。新的表沒有子表時，取消展開頁
  function selectTable (key: string): void {
    table.value = key
    relation.value = relations.value[0] ?? null
    if (relation.value === null) {
      expanded.value = false
    }
    applyNameDefaults(key)
    resetView()
  }

  // 保留兩個類型都有的位置。種類改變時，檔名與標題也改為預設值
  function selectType (value: ViewLayout): void {
    const before = kind.value
    type.value = value
    if (table.value === null) {
      return
    }
    if (kind.value !== before) {
      applyNameDefaults(table.value)
    }
    if (sketchSummary.value) {
      view.value = changeLayout(view.value, value, sketchSummary.value)
    }
  }

  // 展開頁與其他頁面的欄位屬於不同的表，切換時檔名、標題與各位置改為預設值
  function selectExpanded (value: boolean | null): void {
    expanded.value = value === true
    if (table.value === null) {
      return
    }
    relation.value ??= relations.value[0] ?? null
    applyNameDefaults(table.value)
    resetView()
  }

  // 換子表時，檔名、標題與各位置改為此子表的預設值
  function selectRelation (value: string): void {
    relation.value = relations.value.find(item => relationKey(item) === value) ?? null
    if (table.value !== null) {
      applyNameDefaults(table.value)
    }
    resetView()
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

  function selectInsert (value: boolean | null): void {
    insert.value = value === true
  }

  // 建立中不檢查：新頁面寫入後，檔案已在 paths 中
  const nameError = computed(() => {
    if (table.value === null || name.value === '' || saving.value) {
      return null
    }
    return kind.value === 'child'
      ? childPageNameError(table.value, name.value, files.paths)
      : pageNameError(table.value, name.value, folder.value, files.paths)
  })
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
    && sketchSummary.value !== null
    && name.value !== ''
    && nameError.value === null
    && (folder.value === 'reference' || title.value.trim() !== '')
    && (!showSketch.value || viewError(type.value, view.value, sketchSummary.value) === null))

  function requestOf (key: string): NewPageRequest {
    const base = { table: key, name: name.value }
    const value = type.value
    if (value === 'header') {
      return { ...base, kind: 'detail', title: title.value.trim(), header: hasHeader.value ? view.value : null }
    }
    if (expanded.value) {
      const { child, ref } = relation.value!
      return { ...base, kind: 'child', child, ref, title: title.value.trim(), layout: value, view: view.value, insert: insert.value && hasDetail.value }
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
            :prefix="folder === 'row' ? '[id]/' : undefined"
            variant="outlined"
            @keydown.enter="submit"
          />

          <div class="new-page-dialog__type">
            <v-select
              class="new-page-dialog__layout"
              density="compact"
              :disabled="saving"
              hide-details
              :items="types"
              label="類型"
              :model-value="type"
              variant="outlined"
              @update:model-value="selectType"
            />

            <!-- 沒有子表或類型為詳細頁時停用 -->
            <v-checkbox
              density="compact"
              :disabled="saving || relations.length === 0 || type === 'header'"
              hide-details
              label="展開頁"
              :model-value="expanded"
              @update:model-value="selectExpanded"
            />
          </div>

          <v-select
            v-if="kind === 'child'"
            density="compact"
            :disabled="saving"
            hide-details
            :items="relationItems"
            label="子表"
            :model-value="relation ? relationKey(relation) : null"
            variant="outlined"
            @update:model-value="selectRelation"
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
            v-else-if="kind === 'detail'"
            density="compact"
            :disabled="saving"
            hide-details
            label="標頭"
            :model-value="hasHeader"
            @update:model-value="selectHeader"
          />

          <v-checkbox
            v-else
            density="compact"
            :disabled="saving || !hasDetail"
            hide-details
            :label="hasDetail ? '在詳細頁加入子表區塊' : '在詳細頁加入子表區塊（沒有詳細頁）'"
            :model-value="insert && hasDetail"
            @update:model-value="selectInsert"
          />

          <template v-if="showSketch && sketchSummary">
            <!-- 頁面的設定與各位置的欄位之間。v-divider 的文字只能置中，靠左須自行排列 -->
            <div class="new-page-dialog__section">
              <span class="new-page-dialog__section-label text-body-small text-medium-emphasis">版面配置</span>
              <v-divider />
            </div>

            <ViewPositionFields
              v-model:view="view"
              :disabled="saving"
              :layout="type"
              :summary="sketchSummary"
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

.new-page-dialog__type {
  display: flex;
  align-items: center;
  gap: 12px;
}

.new-page-dialog__layout {
  width: 25%;
  flex: none;
}

.new-page-dialog__code :deep(input) {
  font-family: monospace;
}
</style>
