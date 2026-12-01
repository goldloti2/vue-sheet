<script lang="ts" setup>
  import type { TableSummary } from '../../../shared/api'
  import type { ChartGroupSpec, ChartSpec, ChartType, ChartValueSpec } from '../../../shared/chartPages'
  import { mdiPlus } from '@mdi/js'
  import { computed } from 'vue'
  import { useColorValue } from '@/composables/useColorValue'
  import { useSchemaTypes } from '@/composables/useSchemaTypes'
  import { changeChartType, CHART_TYPE_KEYS, CHART_TYPES, chartError, colorSuggestions, coordinateColumns, defaultValue, fitChart, singleValue } from '../../../shared/chartPages'
  import ChartColorList from './ChartColorList.vue'
  import ChartGroupFields from './ChartGroupFields.vue'
  import ChartValueRow from './ChartValueRow.vue'

  // 圖表頁的 defineChart：種類、分組、系列、座標、數值、堆疊與橫向、顏色
  const props = defineProps<{
    summary: TableSummary
    disabled: boolean
  }>()

  const chart = defineModel<ChartSpec>('chart', { required: true })

  const types = useSchemaTypes()
  const themeColorOf = useColorValue(() => types.value)
  const chartColorOf = (name: string): string | undefined => types.value?.colors.chart[name]
  // 圖表的色盤與條件式格式使用相同的色名
  const colorNames = computed(() => Object.keys(types.value?.colors.chart ?? {}))

  const typeItems = CHART_TYPE_KEYS.map(value => ({ value, title: CHART_TYPES[value].title }))
  const info = computed(() => CHART_TYPES[chart.value.type])
  const columnItems = (radius: boolean) => coordinateColumns(props.summary, radius).map(column => ({ value: column.key, title: column.label ?? column.key, props: { subtitle: column.key } }))
  const axes = computed<{ axis: 'x' | 'y' | 'r', label: string, items: ReturnType<typeof columnItems> }[]>(() => [
    { axis: 'x', label: 'X', items: columnItems(false) },
    { axis: 'y', label: 'Y', items: columnItems(false) },
    ...info.value.coordinates === 'xyr' ? [{ axis: 'r' as const, label: '半徑', items: columnItems(true) }] : [],
  ])
  const suggestions = computed(() => colorSuggestions(chart.value, props.summary))
  const error = computed(() => chartError(chart.value, props.summary))

  // 只能有一個數值時，加入系列即只留第一個數值
  function update (patch: Partial<ChartSpec>): void {
    chart.value = fitChart({ ...chart.value, ...patch }, props.summary)
  }

  function selectType (type: ChartType): void {
    chart.value = changeChartType(chart.value, type, props.summary)
  }

  function updateValue (index: number, value: ChartValueSpec): void {
    update({ values: chart.value.values.map((item, at) => at === index ? value : item) })
  }

  function removeValue (index: number): void {
    update({ values: chart.value.values.filter((_item, at) => at !== index) })
  }

  function addValue (): void {
    update({ values: [...chart.value.values, defaultValue(props.summary)] })
  }
</script>

<template>
  <div class="chart-fields">
    <v-select
      density="compact"
      :disabled="disabled"
      hide-details
      :items="typeItems"
      label="圖表種類"
      :model-value="chart.type"
      variant="outlined"
      @update:model-value="selectType"
    />

    <ChartGroupFields
      v-if="info.group !== null"
      :disabled="disabled"
      :group="chart.group"
      label="分組"
      :limit="info.limit"
      :none-label="info.group === 'optional' ? '（不分組）' : null"
      :summary="summary"
      @update:group="(group: ChartGroupSpec | null) => update({ group })"
    />

    <ChartGroupFields
      v-if="info.series"
      :disabled="disabled"
      :group="chart.series"
      label="系列"
      :limit="false"
      none-label="（無）"
      :summary="summary"
      @update:group="(series: ChartGroupSpec | null) => update({ series })"
    />

    <div v-if="info.coordinates" class="chart-fields__row">
      <v-select
        v-for="item in axes"
        :key="item.axis"
        density="compact"
        :disabled="disabled"
        hide-details
        :items="item.items"
        :label="item.label"
        :model-value="chart[item.axis]"
        variant="outlined"
        @update:model-value="(key: string) => update({ [item.axis]: key })"
      />
    </div>

    <template v-if="info.values">
      <div class="chart-fields__section">
        <span class="chart-fields__section-label text-body-small text-medium-emphasis">數值</span>
        <v-divider />
      </div>

      <ChartValueRow
        v-for="(value, index) in chart.values"
        :key="index"
        :chart-type="chart.type"
        :color-names="colorNames"
        :color-of="themeColorOf"
        :disabled="disabled"
        :removable="chart.values.length > 1"
        :summary="summary"
        :value="value"
        @remove="removeValue(index)"
        @update:value="(next: ChartValueSpec) => updateValue(index, next)"
      />

      <v-btn
        class="chart-fields__add"
        :disabled="disabled || singleValue(chart)"
        :prepend-icon="mdiPlus"
        size="small"
        text="新增數值"
        variant="text"
        @click="addValue"
      />
    </template>

    <div v-if="info.stacked || info.horizontal" class="chart-fields__row">
      <v-checkbox
        v-if="info.stacked"
        density="compact"
        :disabled="disabled"
        hide-details
        label="堆疊"
        :model-value="chart.stacked"
        @update:model-value="checked => update({ stacked: checked === true })"
      />

      <v-checkbox
        v-if="info.horizontal"
        density="compact"
        :disabled="disabled"
        hide-details
        label="橫向"
        :model-value="chart.horizontal"
        @update:model-value="checked => update({ horizontal: checked === true })"
      />
    </div>

    <div class="chart-fields__section">
      <span class="chart-fields__section-label text-body-small text-medium-emphasis">顏色</span>
      <v-divider />
    </div>

    <ChartColorList
      :color-names="colorNames"
      :color-of="chartColorOf"
      :colors="chart.colors"
      :disabled="disabled"
      :suggestions="suggestions"
      @update:colors="colors => update({ colors })"
    />

    <p v-if="error" class="text-body-small text-error">{{ error }}</p>
  </div>
</template>

<style scoped>
.chart-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.chart-fields__row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.chart-fields__add {
  align-self: flex-start;
}

.chart-fields__section {
  display: flex;
  align-items: center;
  gap: 8px;
}

.chart-fields__section-label {
  flex: none;
  white-space: nowrap;
}
</style>
