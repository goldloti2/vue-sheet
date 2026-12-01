<script lang="ts" setup>
  import type { TableSummary } from '../../../shared/api'
  import type { ChartGroupSpec } from '../../../shared/chartPages'
  import { mdiTune } from '@mdi/js'
  import { computed, shallowRef } from 'vue'
  import { changeGroupKey, DATE_UNITS, defaultGroup, groupColumns, groupOptionsOf, searchableHint } from '../../../shared/chartPages'
  import { countText, parseCount, SEPARATOR_ITEMS, separatorChoice, separatorValue } from './chartInputs'

  // 圖表的一個分組或系列：欄位、date 的單位與更多選項
  const props = defineProps<{
    label: string
    summary: TableSummary
    /** 不選欄位的選項的名稱，例如「（無）」。null 時必須選欄位 */
    noneLabel: string | null
    /** 有「前幾組」 */
    limit: boolean
    disabled: boolean
  }>()

  const group = defineModel<ChartGroupSpec | null>('group', { required: true })

  // 不選欄位的選項的值，不會是欄位的 key
  const NONE = '-'
  const ORDER_BY = [{ value: 'group', title: '分組' }, { value: 'value', title: '第一個數值' }]
  const DIRECTIONS = [{ value: 'asc', title: '升序' }, { value: 'desc', title: '降序' }]

  // 更多選項是否展開
  const expanded = shallowRef(false)

  const items = computed(() => [
    ...props.noneLabel === null ? [] : [{ value: NONE, title: props.noneLabel }],
    ...groupColumns(props.summary).map(column => ({ value: column.key, title: column.label ?? column.key, props: { subtitle: column.key } })),
  ])
  const selected = computed(() => group.value?.key ?? (props.noneLabel === null ? null : NONE))
  const options = computed(() => group.value ? groupOptionsOf(props.summary, group.value.key) : null)
  const hint = computed(() => group.value ? searchableHint(group.value.key, props.summary) ?? '' : '')

  function selectKey (key: string): void {
    if (key === NONE) {
      group.value = null
      expanded.value = false
      return
    }
    group.value = group.value ? changeGroupKey(group.value, key, props.summary) : defaultGroup(props.summary, key)
  }

  function update (patch: Partial<ChartGroupSpec>): void {
    if (group.value) {
      group.value = { ...group.value, ...patch }
    }
  }
</script>

<template>
  <div class="chart-group-fields">
    <div class="chart-group-fields__row">
      <v-select
        density="compact"
        :disabled="disabled"
        hide-details
        :items="items"
        :label="label"
        :model-value="selected"
        variant="outlined"
        @update:model-value="selectKey"
      />

      <v-select
        v-if="group && options?.unit"
        class="chart-group-fields__unit"
        density="compact"
        :disabled="disabled"
        hide-details
        :items="DATE_UNITS"
        label="單位"
        :model-value="group.unit"
        variant="outlined"
        @update:model-value="unit => update({ unit })"
      />

      <v-btn
        v-if="group"
        :aria-label="`${label}的更多選項`"
        :color="expanded ? 'primary' : undefined"
        :disabled="disabled"
        icon
        size="small"
        variant="text"
        @click="expanded = !expanded"
      >
        <v-icon :icon="mdiTune" />
        <v-tooltip activator="parent" location="top" :text="expanded ? '收合更多選項' : '更多選項'" />
      </v-btn>
    </div>

    <!-- 提示在整行之下，按鈕對齊選單的中線 -->
    <p v-if="hint" class="chart-group-fields__hint text-body-small text-medium-emphasis">{{ hint }}</p>

    <div v-if="group && options && expanded" class="chart-group-fields__details">
      <v-text-field
        v-if="options.bins"
        autocomplete="off"
        density="compact"
        :disabled="disabled"
        hide-details
        label="段數"
        min="1"
        :model-value="countText(group.bins)"
        persistent-placeholder
        placeholder="5"
        type="number"
        variant="outlined"
        @update:model-value="text => update({ bins: parseCount(text) })"
      />

      <v-select
        density="compact"
        :disabled="disabled"
        hide-details
        :items="ORDER_BY"
        label="排序依"
        :model-value="group.order.by"
        variant="outlined"
        @update:model-value="by => update({ order: { ...group!.order, by } })"
      />

      <v-select
        density="compact"
        :disabled="disabled"
        hide-details
        :items="DIRECTIONS"
        label="方向"
        :model-value="group.order.direction"
        variant="outlined"
        @update:model-value="direction => update({ order: { ...group!.order, direction } })"
      />

      <v-text-field
        v-if="limit"
        autocomplete="off"
        density="compact"
        :disabled="disabled"
        hide-details
        label="前幾組"
        min="1"
        :model-value="countText(group.limit)"
        persistent-placeholder
        placeholder="預設"
        type="number"
        variant="outlined"
        @update:model-value="text => update({ limit: parseCount(text) })"
      />

      <v-select
        v-if="options.separator"
        density="compact"
        :disabled="disabled"
        hide-details
        :items="SEPARATOR_ITEMS"
        label="千分位"
        :model-value="separatorChoice(group.separator)"
        variant="outlined"
        @update:model-value="choice => update({ separator: separatorValue(choice) })"
      />

      <v-checkbox
        density="compact"
        :disabled="disabled"
        hide-details
        label="不列入空白"
        :model-value="group.excludeBlank"
        @update:model-value="value => update({ excludeBlank: value === true })"
      />
    </div>
  </div>
</template>

<style scoped>
.chart-group-fields__row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.chart-group-fields__hint {
  margin-top: 4px;
  padding-left: 16px;
}

.chart-group-fields__unit {
  width: 96px;
  flex: none;
}

.chart-group-fields__details {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding-left: 16px;
}
</style>
