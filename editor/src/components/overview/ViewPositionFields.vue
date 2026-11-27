<script lang="ts" setup>
  import type { TableSummary } from '../../../shared/api'
  import type { ViewLayout, ViewSelection } from '../../../shared/pageFiles'
  import { computed } from 'vue'
  import { positionOptions, positionsOf } from '../../../shared/pageFiles'
  import LayoutSketch from './LayoutSketch.vue'

  // 選擇各位置的欄位的示意圖。類型的選單在小視窗中
  const props = defineProps<{
    layout: ViewLayout
    summary: TableSummary
    disabled: boolean
  }>()

  const view = defineModel<ViewSelection>('view', { required: true })

  const fields = computed(() => positionsOf(props.layout, props.summary).map(position => ({
    position,
    options: positionOptions(position, props.summary),
  })))

  // 留空時刪除此位置
  function selectColumn (id: string, key: string | null): void {
    const { [id]: _removed, ...rest } = view.value
    view.value = key === null ? rest : { ...rest, [id]: key }
  }
</script>

<template>
  <LayoutSketch
    :disabled="disabled"
    :fields="fields"
    :layout="layout"
    :view="view"
    @select="selectColumn"
  />
</template>
