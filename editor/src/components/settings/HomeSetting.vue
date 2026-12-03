<script lang="ts" setup>
  import type { HomeRedirectModel } from '../../../shared/homeRedirect'
  import { mdiAlertOutline } from '@mdi/js'
  import { computed } from 'vue'
  import { HOME_FILE } from '../../../shared/homeRedirect'
  import SettingFallback from './SettingFallback.vue'

  // 起始頁面：/（首頁本身，不轉址），或專案中其他有網址的頁面
  const props = defineProps<{
    model: HomeRedirectModel
    /** 專案中有網址的頁面的網址，依網址排序 */
    routes: readonly string[]
  }>()

  const emit = defineEmits<{
    select: [redirect: string | null]
  }>()

  // 選單中 / 的值：不轉址
  const NONE = '$none'

  const current = computed(() => props.model.redirect?.kind === 'value' ? props.model.redirect.value : null)
  const items = computed(() => {
    const routes = props.routes.filter(route => route !== '/')
    const missing = current.value !== null && !routes.includes(current.value) ? [current.value] : []
    return [{ title: '/', value: NONE }, ...[...missing, ...routes].map(route => ({ title: route, value: route }))]
  })
  // 目前的網址找不到頁面
  const missing = computed(() => current.value !== null && !props.routes.includes(current.value))

  function select (value: string | null): void {
    const redirect = value === null || value === NONE ? null : value
    if (redirect !== current.value) {
      emit('select', redirect)
    }
  }
</script>

<template>
  <div class="settings-grid">
    <span class="text-body-medium">起始頁面</span>

    <div v-if="model.redirect?.kind === 'value'" class="home-setting__value">
      <v-select
        density="compact"
        hide-details
        :items="items"
        :model-value="current ?? NONE"
        variant="outlined"
        @update:model-value="select"
      />

      <span v-if="missing" class="home-setting__warning">
        <v-icon :icon="mdiAlertOutline" size="16" />
        找不到頁面
      </span>
    </div>

    <SettingFallback v-else :file="HOME_FILE" name="definePage" :value="model.redirect" />
  </div>
</template>

<style scoped>
.home-setting__value {
  display: flex;
  gap: 8px;
  align-items: center;
}

.home-setting__value > .v-select {
  flex: 1 1 0;
  min-width: 0;
}

.home-setting__warning {
  display: inline-flex;
  flex: none;
  gap: 4px;
  align-items: center;
  color: rgb(var(--v-theme-warning));
}
</style>
