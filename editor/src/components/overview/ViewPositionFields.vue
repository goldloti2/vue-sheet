<script lang="ts" setup>
  import type { TableSummary } from '../../../shared/api'
  import type { ListLayout, ViewSelection } from '../../../shared/pageFiles'
  import { computed } from 'vue'
  import { changeLayout, LIST_LAYOUTS, positionOptions, positionsOf } from '../../../shared/pageFiles'
  import LayoutSketch from './LayoutSketch.vue'

  // 版面的選單，以及選擇各位置的欄位的示意圖
  const props = defineProps<{
    summary: TableSummary
    disabled: boolean
  }>()

  const layout = defineModel<ListLayout>('layout', { required: true })
  const view = defineModel<ViewSelection>('view', { required: true })

  const layouts = Object.entries(LIST_LAYOUTS).map(([value, { title }]) => ({ value, title }))

  const fields = computed(() => positionsOf(layout.value, props.summary).map(position => ({
    position,
    options: positionOptions(position, props.summary),
  })))

  function selectLayout (value: ListLayout): void {
    view.value = changeLayout(view.value, value, props.summary)
    layout.value = value
  }

  // 留空時刪除此位置
  function selectColumn (id: string, key: string | null): void {
    const { [id]: _removed, ...rest } = view.value
    view.value = key === null ? rest : { ...rest, [id]: key }
  }
</script>

<template>
  <v-select
    class="view-position-fields__layout"
    density="compact"
    :disabled="disabled"
    hide-details
    :items="layouts"
    label="版面"
    :model-value="layout"
    variant="outlined"
    @update:model-value="selectLayout"
  />

  <LayoutSketch
    :disabled="disabled"
    :fields="fields"
    :layout="layout"
    :view="view"
    @select="selectColumn"
  />
</template>

<style scoped>
.view-position-fields__layout {
  width: 25%;
  flex: none;
}
</style>
