<script lang="ts" setup>
  import type { ChartColorSpec } from '../../../shared/chartPages'
  import { mdiDeleteOutline, mdiPlus } from '@mdi/js'
  import ColorSwatches from '../schema/ColorSwatches.vue'

  // 圖表的顏色：每一行為圖上的名稱與色名
  const props = defineProps<{
    /** 名稱的建議。value 為寫入的名稱，title 為顯示的名稱 */
    suggestions: readonly { value: string, title: string }[]
    /** 圖表的色盤的色名，依色盤的順序 */
    colorNames: readonly string[]
    colorOf: (name: string) => string | undefined
    disabled: boolean
  }>()

  const colors = defineModel<ChartColorSpec[]>('colors', { required: true })

  function update (index: number, patch: Partial<ChartColorSpec>): void {
    colors.value = colors.value.map((item, at) => at === index ? { ...item, ...patch } : item)
  }

  // 新的一行為還沒使用的第一個顏色
  function add (): void {
    const used = new Set(colors.value.map(item => item.color))
    const color = props.colorNames.find(name => !used.has(name)) ?? props.colorNames[0] ?? ''
    colors.value = [...colors.value, { name: '', color }]
  }

  function remove (index: number): void {
    colors.value = colors.value.filter((_item, at) => at !== index)
  }
</script>

<template>
  <div class="chart-color-list">
    <div v-for="(item, index) in colors" :key="index" class="chart-color-list__row">
      <!-- 可輸入建議以外的名稱，例如 date 或 number 的組名 -->
      <v-combobox
        class="chart-color-list__name"
        density="compact"
        :disabled="disabled"
        hide-details
        :items="suggestions"
        label="名稱"
        :model-value="item.name"
        :return-object="false"
        variant="outlined"
        @update:model-value="(name: string | null) => update(index, { name: name ?? '' })"
      />

      <ColorSwatches
        :color-of="colorOf"
        :disabled="disabled"
        :names="colorNames"
        :none="false"
        :selected="item.color"
        @select="color => color !== null && update(index, { color })"
      />

      <v-btn
        aria-label="刪除顏色"
        :disabled="disabled"
        :icon="mdiDeleteOutline"
        size="small"
        variant="text"
        @click="remove(index)"
      />
    </div>

    <v-btn
      class="chart-color-list__add"
      :disabled="disabled"
      :prepend-icon="mdiPlus"
      size="small"
      text="新增顏色"
      variant="text"
      @click="add"
    />
  </div>
</template>

<style scoped>
.chart-color-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.chart-color-list__row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.chart-color-list__name {
  width: 160px;
  flex: none;
}

.chart-color-list__add {
  align-self: flex-start;
}
</style>
