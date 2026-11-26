<script lang="ts" setup>
  import type { PreviewSource, PreviewStatus } from '../../../shared/preview'
  import { computed } from 'vue'
  import { PREVIEW_SOURCES } from '../../../shared/preview'

  // 預覽下方的一列：資料來源
  const props = defineProps<{
    status: PreviewStatus
  }>()

  const emit = defineEmits<{
    start: [source: PreviewSource]
  }>()

  const SOURCE_TITLES: Record<PreviewSource, string> = {
    mock: '本地測試',
    fake: '線上測試',
    sheet: '線上正式',
  }

  const sources = computed(() => PREVIEW_SOURCES.map(source => ({
    value: source,
    title: SOURCE_TITLES[source],
    subtitle: props.status.unavailable[source],
    disabled: props.status.unavailable[source] !== undefined,
  })))

  const source = computed({
    get: () => props.status.source,
    set: next => emit('start', next),
  })
</script>

<template>
  <v-toolbar class="preview-source-bar px-2" color="surface" density="compact">
    <v-select
      v-model="source"
      aria-label="資料來源"
      class="preview-source-bar__source"
      density="compact"
      :disabled="status.state === 'starting'"
      hide-details
      :item-props="true"
      :items="sources"
      variant="outlined"
    />
  </v-toolbar>
</template>

<style scoped>
.preview-source-bar {
  flex: none;
  border-top: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.preview-source-bar__source {
  flex: 0 1 180px;
}
</style>
