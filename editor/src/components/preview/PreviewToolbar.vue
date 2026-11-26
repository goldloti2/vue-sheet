<script lang="ts" setup>
  import type { PreviewStatus } from '../../../shared/preview'
  import type { PreviewDevice } from './types'
  import { mdiCellphone, mdiChevronRight, mdiFullscreen, mdiFullscreenExit, mdiLinkVariant, mdiLinkVariantOff, mdiMonitor, mdiRefresh } from '@mdi/js'

  // 預覽上方的工具列。資料來源在下方的一列（PreviewSourceBar）
  defineProps<{
    status: PreviewStatus
  }>()

  const emit = defineEmits<{
    reload: []
    collapse: []
  }>()

  const device = defineModel<PreviewDevice>('device', { required: true })
  const fullWindow = defineModel<boolean>('fullWindow', { required: true })
  // 新增頁面後，預覽前往新的頁面
  const openCreated = defineModel<boolean>('openCreated', { required: true })
</script>

<template>
  <v-toolbar class="preview-toolbar px-2" color="surface" density="compact">
    <v-btn-toggle
      v-model="device"
      color="primary"
      density="compact"
      mandatory
      variant="text"
    >
      <v-btn aria-label="電腦版" icon value="desktop">
        <v-icon :icon="mdiMonitor" />
        <v-tooltip activator="parent" location="bottom" text="電腦版" />
      </v-btn>

      <v-btn aria-label="手機版" icon value="mobile">
        <v-icon :icon="mdiCellphone" />
        <v-tooltip activator="parent" location="bottom" text="手機版" />
      </v-btn>
    </v-btn-toggle>

    <v-spacer />

    <v-btn
      aria-label="在預覽中開啟新增頁面"
      :aria-pressed="openCreated"
      :color="openCreated ? 'primary' : undefined"
      icon
      @click="openCreated = !openCreated"
    >
      <v-icon :icon="openCreated ? mdiLinkVariant : mdiLinkVariantOff" />
      <v-tooltip activator="parent" location="bottom" :text="openCreated ? '在預覽中開啟新增頁面：開啟' : '在預覽中開啟新增頁面：關閉'" />
    </v-btn>

    <v-btn
      aria-label="重新整理"
      :disabled="status.state !== 'running'"
      icon
      @click="emit('reload')"
    >
      <v-icon :icon="mdiRefresh" />
      <v-tooltip activator="parent" location="bottom" text="重新整理" />
    </v-btn>

    <v-btn
      :aria-label="fullWindow ? '結束全視窗' : '全視窗'"
      icon
      @click="fullWindow = !fullWindow"
    >
      <v-icon :icon="fullWindow ? mdiFullscreenExit : mdiFullscreen" />
      <v-tooltip activator="parent" location="bottom" :text="fullWindow ? '結束全視窗' : '全視窗'" />
    </v-btn>

    <v-btn
      v-if="!fullWindow"
      aria-label="收合預覽"
      icon
      @click="emit('collapse')"
    >
      <v-icon :icon="mdiChevronRight" />
      <v-tooltip activator="parent" location="bottom" text="收合預覽" />
    </v-btn>
  </v-toolbar>
</template>

<style scoped>
.preview-toolbar {
  flex: none;
}
</style>
