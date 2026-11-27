<script lang="ts" setup>
  import type { ViewLayout, ViewPosition, ViewSelection } from '../../../shared/pageFiles'
  import { computed } from 'vue'
  import SketchPosition from './SketchPosition.vue'

  // 版面的一列或詳細頁的標頭的示意圖，只呈現各位置，不套用 App 的樣式。按下位置即選擇欄位
  const props = defineProps<{
    layout: ViewLayout
    /** 各位置與可以選的欄位 */
    fields: readonly { position: ViewPosition, options: readonly { key: string, label: string }[] }[]
    view: ViewSelection
    disabled: boolean
  }>()

  const emit = defineEmits<{
    select: [id: string, key: string | null]
  }>()

  // 格線的區域名稱不能有「.」
  const cells = computed(() => props.fields.map(field => ({ ...field, area: field.position.id.replace('.', '-') })))

  const hasImage = computed(() => props.fields.some(({ position }) => position.image))
</script>

<template>
  <div class="layout-sketch" :class="[`layout-sketch--${layout}`, { 'layout-sketch--no-image': !hasImage }]">
    <SketchPosition
      v-for="cell in cells"
      :key="cell.position.id"
      :area="cell.area"
      :disabled="disabled"
      :options="cell.options"
      :position="cell.position"
      :selected="view[cell.position.id]"
      @select="emit('select', cell.position.id, $event)"
    />
  </div>
</template>

<style scoped>
.layout-sketch {
  display: grid;
  gap: 10px;
  align-items: center;
  padding: 12px 8px 8px;
  border: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 4px;
}

/* 左側的縮圖與四個角 */
.layout-sketch--list {
  grid-template: 'image title subtitle' auto 'image summary aside' auto / 56px minmax(0, 1fr) minmax(0, 1fr);
}

.layout-sketch--list.layout-sketch--no-image {
  grid-template: 'title subtitle' auto 'summary aside' auto / minmax(0, 1fr) minmax(0, 1fr);
}

/* 圓形頭像與右側的兩行 */
.layout-sketch--profile {
  grid-template: 'image title' auto 'image subtitle' auto / 56px minmax(0, 1fr);
}

.layout-sketch--profile.layout-sketch--no-image {
  grid-template: 'title' auto 'subtitle' auto / minmax(0, 1fr);
}

.layout-sketch--profile :deep(.sketch-position--image) {
  aspect-ratio: 1;
  border-radius: 50%;
}

/* 上方的方形圖片與下方的兩行 */
.layout-sketch--gallery {
  width: 160px;
  margin-inline: auto;
  grid-template: 'image' auto 'title' auto 'subtitle' auto / minmax(0, 1fr);
}

.layout-sketch--gallery :deep(.sketch-position--image) {
  aspect-ratio: 1;
}

.layout-sketch--gallery.layout-sketch--no-image {
  grid-template: 'title' auto 'subtitle' auto / minmax(0, 1fr);
}

/* 頭像與標題、預覽圖、內容 */
.layout-sketch--card {
  grid-template:
    'header-image header-title' auto
    'header-image header-subtitle' auto
    'body-image body-image' 72px
    'body-title body-title' auto
    'body-subtitle body-subtitle' auto
    'body-summary body-summary' auto
    / 56px minmax(0, 1fr);
}

.layout-sketch--card.layout-sketch--no-image {
  grid-template:
    'header-title' auto
    'header-subtitle' auto
    'body-title' auto
    'body-subtitle' auto
    'body-summary' auto
    / minmax(0, 1fr);
}

/* 上方的大圖與下方的三行 */
.layout-sketch--header {
  grid-template: 'image' 72px 'title' auto 'subtitle' auto 'summary' auto / minmax(0, 1fr);
}

.layout-sketch--header.layout-sketch--no-image {
  grid-template: 'title' auto 'subtitle' auto 'summary' auto / minmax(0, 1fr);
}
</style>
