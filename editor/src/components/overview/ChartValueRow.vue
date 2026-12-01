<script lang="ts" setup>
  import type { TableSummary } from '../../../shared/api'
  import type { ChartStat, ChartType, ChartValueSpec } from '../../../shared/chartPages'
  import { mdiDeleteOutline, mdiTune } from '@mdi/js'
  import { computed, shallowRef } from 'vue'
  import { changeValueKey, changeValueStat, CHART_STATS, CHART_TYPES, valueColumns, valueLabelOf } from '../../../shared/chartPages'
  import ColorSwatches from '../schema/ColorSwatches.vue'
  import { SEPARATOR_ITEMS, separatorChoice, separatorValue } from './chartInputs'

  // 圖表的一個數值：統計、欄位，以及更多選項
  const props = defineProps<{
    summary: TableSummary
    chartType: ChartType
    /** 數字的顏色可選的色名 */
    colorNames: readonly string[]
    colorOf: (name: string) => string | undefined
    /** 只剩一個數值時不可刪除 */
    removable: boolean
    disabled: boolean
  }>()

  const emit = defineEmits<{
    remove: []
  }>()

  const value = defineModel<ChartValueSpec>('value', { required: true })

  const DRAW_TYPES = [{ value: 'bar', title: 'bar' }, { value: 'line', title: 'line' }]
  const AXES = [{ value: 'left', title: '左' }, { value: 'right', title: '右' }]

  // 更多選項是否展開
  const expanded = shallowRef(false)

  const info = computed(() => CHART_TYPES[props.chartType])
  const columns = computed(() => valueColumns(props.summary).map(column => ({ value: column.key, title: column.label ?? column.key, props: { subtitle: column.key } })))
  const duration = computed(() => props.summary.columns.find(column => column.key === value.value.key)?.type === 'duration')
  // 數值的圖表的選單的值。與整張圖表相同時 type 為 null
  const drawType = computed(() => value.value.type ?? (props.chartType === 'line' ? 'line' : 'bar'))
  const percentable = computed(() => value.value.stat === 'count' || value.value.stat === 'sum')

  function update (patch: Partial<ChartValueSpec>): void {
    value.value = { ...value.value, ...patch }
  }

  // 與整張圖表相同的種類不寫入
  function selectDrawType (type: 'bar' | 'line'): void {
    update({ type: type === props.chartType ? null : type })
  }
</script>

<template>
  <div class="chart-value-row">
    <div class="chart-value-row__main">
      <v-select
        class="chart-value-row__stat"
        density="compact"
        :disabled="disabled"
        hide-details
        :items="CHART_STATS"
        label="統計"
        :model-value="value.stat"
        variant="outlined"
        @update:model-value="(stat: ChartStat) => value = changeValueStat(value, stat, summary)"
      />

      <v-select
        density="compact"
        :disabled="disabled || value.stat === 'count'"
        hide-details
        :items="columns"
        label="欄位"
        :model-value="value.key"
        variant="outlined"
        @update:model-value="(key: string) => value = changeValueKey(value, key, summary)"
      />

      <v-btn
        aria-label="數值的更多選項"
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

      <v-btn
        aria-label="刪除數值"
        :disabled="disabled || !removable"
        :icon="mdiDeleteOutline"
        size="small"
        variant="text"
        @click="emit('remove')"
      />
    </div>

    <div v-if="expanded" class="chart-value-row__details">
      <v-text-field
        autocomplete="off"
        density="compact"
        :disabled="disabled"
        hide-details
        label="標籤名稱"
        :model-value="value.label"
        persistent-placeholder
        :placeholder="valueLabelOf({ ...value, label: '' }, summary)"
        variant="outlined"
        @update:model-value="label => update({ label })"
      />

      <template v-if="info.mixed">
        <v-select
          density="compact"
          :disabled="disabled"
          hide-details
          :items="DRAW_TYPES"
          label="圖表"
          :model-value="drawType"
          variant="outlined"
          @update:model-value="selectDrawType"
        />

        <v-select
          density="compact"
          :disabled="disabled"
          hide-details
          :items="AXES"
          label="軸"
          :model-value="value.axis"
          variant="outlined"
          @update:model-value="axis => update({ axis })"
        />
      </template>

      <v-select
        v-if="!value.percent"
        density="compact"
        :disabled="disabled"
        hide-details
        :items="SEPARATOR_ITEMS"
        label="千分位"
        :model-value="separatorChoice(value.separator)"
        variant="outlined"
        @update:model-value="choice => update({ separator: separatorValue(choice) })"
      />

      <v-checkbox
        v-if="percentable"
        density="compact"
        :disabled="disabled"
        hide-details
        label="百分比"
        :model-value="value.percent"
        @update:model-value="checked => update({ percent: checked === true, separator: checked === true ? null : value.separator })"
      />

      <template v-if="info.format">
        <v-checkbox
          density="compact"
          :disabled="disabled"
          hide-details
          label="正數加 +"
          :model-value="value.sign"
          @update:model-value="checked => update({ sign: checked === true })"
        />

        <v-text-field
          v-if="!duration"
          autocomplete="off"
          density="compact"
          :disabled="disabled"
          hide-details
          label="單位"
          :model-value="value.suffix"
          variant="outlined"
          @update:model-value="suffix => update({ suffix })"
        />

        <div class="chart-value-row__color">
          <span class="text-body-small text-medium-emphasis">數字的顏色</span>

          <ColorSwatches
            :color-of="colorOf"
            :disabled="disabled"
            :names="colorNames"
            :selected="value.textColor"
            @select="textColor => update({ textColor })"
          />
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.chart-value-row__main {
  display: flex;
  align-items: center;
  gap: 8px;
}

.chart-value-row__stat {
  width: 96px;
  flex: none;
}

.chart-value-row__details {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding-left: 16px;
}

.chart-value-row__color {
  display: flex;
  align-items: center;
  gap: 8px;
  grid-column: 1 / -1;
}
</style>
