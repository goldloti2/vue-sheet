<script lang="ts" setup>
  import type { PageForm, PagePart } from '@/composables/usePageForm'
  import { computed } from 'vue'
  import { relationKey } from '@/composables/usePageForm'
  import ChartFields from './ChartFields.vue'
  import ColumnTabsFields from './ColumnTabsFields.vue'
  import TabPagesFields from './TabPagesFields.vue'
  import ViewPositionFields from './ViewPositionFields.vue'

  const props = defineProps<{
    /** 一個頁面的表單（usePageForm 的回傳值，以 reactive 包裝） */
    form: PageForm
    /** 顯示此頁面的第一頁或第二頁 */
    part: PagePart
    disabled: boolean
  }>()

  const emit = defineEmits<{
    /** 於檔名或標題按下 Enter */
    submit: []
  }>()

  const referable = computed(() => ['list', 'chart', 'tabs'].includes(props.form.kind))
</script>

<template>
  <div v-if="part === 'basic'" class="page-form-fields">
    <!-- 固定的展開頁不可修改表、展開頁與子表。頁籤用列表不可修改表、引用畫面與展開頁。加入頁籤頁時不可修改表、類型與引用畫面。選擇表之前，資料夾、檔名與展開頁停用 -->
    <v-select
      density="compact"
      :disabled="disabled || form.fixed || form.tabList || form.origin !== null"
      hide-details
      :items="form.tables"
      label="表"
      :model-value="form.tableChoice"
      variant="outlined"
      @update:model-value="form.selectTable"
    />

    <!-- 複製原頁的列表的類型固定為原頁的版面 -->
    <v-select
      v-if="form.typeShown"
      density="compact"
      :disabled="disabled || form.copied || form.origin !== null"
      hide-details
      :items="form.types"
      label="類型"
      :model-value="form.type"
      variant="outlined"
      @update:model-value="form.selectType"
    />

    <!-- 引用畫面與頁籤頁可選擇現有的資料夾，或輸入新的獨立頁面的資料夾。其他頁面顯示表的資料夾 -->
    <v-combobox
      autocomplete="off"
      class="page-form-fields__code"
      density="compact"
      :disabled="disabled || !form.chosen || !form.directoryShown"
      :error-messages="form.directoryMessage ?? undefined"
      hide-details="auto"
      :items="form.directoryItems"
      label="資料夾"
      :model-value="form.pageDirectory"
      :return-object="false"
      variant="outlined"
      @update:model-value="form.selectDirectory"
    />

    <v-text-field
      autocomplete="off"
      class="page-form-fields__code"
      density="compact"
      :disabled="disabled || !form.chosen"
      :error-messages="form.nameError ?? undefined"
      hide-details="auto"
      :hint="form.nameHint"
      label="檔名"
      :model-value="form.name"
      persistent-hint
      :prefix="form.folder === 'row' ? '[id]/' : undefined"
      variant="outlined"
      @keydown.enter="emit('submit')"
      @update:model-value="form.editName"
    />

    <v-text-field
      v-if="form.folder !== 'reference'"
      autocomplete="off"
      density="compact"
      :disabled="disabled"
      hide-details
      label="標題"
      :model-value="form.title"
      variant="outlined"
      @keydown.enter="emit('submit')"
      @update:model-value="form.editTitle"
    />

    <v-checkbox
      v-if="form.kind === 'child' && !form.fixed"
      density="compact"
      :disabled="disabled || !form.hasDetail"
      hide-details
      :label="form.hasDetail ? '在詳細頁加入子表區塊' : '在詳細頁加入子表區塊（沒有詳細頁）'"
      :model-value="form.insert && form.hasDetail"
      @update:model-value="form.selectInsert"
    />

    <!-- 列表、圖表與頁籤頁才可為引用畫面 -->
    <v-checkbox
      v-else
      density="compact"
      :disabled="disabled || !referable || form.tabList || form.origin !== null"
      hide-details
      label="引用畫面（沒有網址）"
      :model-value="form.reference && referable"
      @update:model-value="form.selectReference"
    />

    <!-- 沒有子表或類型為詳細頁、圖表、頁籤頁時停用 -->
    <v-checkbox
      density="compact"
      :disabled="disabled || form.fixed || form.tabList || form.relations.length === 0 || form.type === 'header' || form.type === 'chart' || form.type === 'tabs'"
      hide-details
      label="展開頁"
      :model-value="form.expanded"
      @update:model-value="form.selectExpanded"
    />

    <v-select
      v-if="form.kind === 'child'"
      density="compact"
      :disabled="disabled || form.fixed"
      hide-details
      :items="form.relationItems"
      label="子表"
      :model-value="form.relation ? relationKey(form.relation) : null"
      variant="outlined"
      @update:model-value="form.selectRelation"
    />
  </div>

  <div v-else-if="form.chosen" class="page-form-fields">
    <v-checkbox
      v-if="form.kind === 'detail'"
      density="compact"
      :disabled="disabled"
      hide-details
      label="標頭"
      :model-value="form.hasHeader"
      @update:model-value="form.selectHeader"
    />

    <template v-if="form.showSketch && form.sketchSummary && form.viewLayout">
      <!-- 頁面的設定與各位置的欄位之間。v-divider 的文字只能置中，靠左須自行排列 -->
      <div class="page-form-fields__section">
        <span class="page-form-fields__section-label text-body-small text-medium-emphasis">版面配置</span>
        <v-divider />
      </div>

      <ViewPositionFields
        :disabled="disabled"
        :layout="form.viewLayout"
        :summary="form.sketchSummary"
        :view="form.view"
        @update:view="form.editView"
      />
    </template>

    <template v-if="form.kind === 'chart' && form.chart && form.sketchSummary">
      <div class="page-form-fields__section">
        <span class="page-form-fields__section-label text-body-small text-medium-emphasis">圖表</span>
        <v-divider />
      </div>

      <ChartFields
        :chart="form.chart"
        :disabled="disabled"
        :summary="form.sketchSummary"
        @update:chart="form.editChart"
      />
    </template>

    <template v-if="form.kind === 'tabs'">
      <div class="page-form-fields__section">
        <span class="page-form-fields__section-label text-body-small text-medium-emphasis">頁籤</span>
        <v-divider />
      </div>

      <!-- 整個頁籤頁一種來源。加入頁籤頁時固定為欄位 -->
      <v-radio-group
        class="page-form-fields__source"
        density="compact"
        :disabled="disabled || form.origin !== null"
        hide-details
        inline
        label="頁籤來源"
        :model-value="form.tabSource"
        @update:model-value="form.selectTabSource"
      >
        <v-radio label="欄位" value="column" />
        <v-radio label="現有頁面" value="pages" />
      </v-radio-group>

      <ColumnTabsFields v-if="form.tabSource === 'column'" :disabled="disabled" :form="form" />

      <TabPagesFields v-else :disabled="disabled" :tabs="form.tabs" @update:tabs="form.editTabs" />

      <p v-if="form.contentError" class="text-body-small text-error">{{ form.contentError }}</p>
    </template>

    <template v-if="form.blockItems.length > 0">
      <div class="page-form-fields__section">
        <span class="page-form-fields__section-label text-body-small text-medium-emphasis">子表區塊</span>
        <v-divider />
      </div>

      <!-- 已有 [id]/子表.vue 的項目使用此檔，其他項目於之後的頁新增展開頁 -->
      <v-checkbox
        v-for="item in form.blockItems"
        :key="item.key"
        density="compact"
        :disabled="disabled"
        hide-details
        :label="item.relation.title"
        :model-value="item.checked"
        @update:model-value="value => form.selectBlock(item.key, value)"
      />
    </template>
  </div>
</template>

<style scoped>
.page-form-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.page-form-fields__section {
  display: flex;
  align-items: center;
  gap: 8px;
}

.page-form-fields__section-label {
  flex: none;
  white-space: nowrap;
}

.page-form-fields__source :deep(.v-selection-control-group) {
  column-gap: 1em;
}

.page-form-fields__code :deep(input) {
  font-family: monospace;
}
</style>
