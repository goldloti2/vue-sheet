<script lang="ts" setup>
  import type { PageDeletion } from '../../../shared/pageFiles'
  import { computed, shallowRef, watch } from 'vue'
  import { planPageDeletion } from '@/api'
  import { usePageDialogs } from '@/composables/usePageDialogs'
  import { usePageFiles } from '@/composables/usePageFiles'
  import { useFilesStore } from '@/stores/files'
  import { pageRoutes } from '../../../shared/navigationForm'

  const files = useFilesStore()
  const pages = usePageFiles()
  const { deletingPage } = usePageDialogs()
  const saving = shallowRef(false)
  // 服務算出的修改。載入前為 null
  const deletion = shallowRef<PageDeletion | null>(null)

  const open = computed({
    get: () => deletingPage.value !== null,
    set: value => {
      if (!value) {
        deletingPage.value = null
      }
    },
  })
  const location = computed(() => deletingPage.value === null ? '' : files.locationOf(deletingPage.value))
  // 一併移除的子表區塊與頁籤
  const childLists = computed(() => deletion.value?.removals.filter(item => item.kind === 'child') ?? [])
  const tabs = computed(() => deletion.value?.removals.filter(item => item.kind === 'tab') ?? [])
  // 導覽中連到此頁的項目
  const navTitles = computed(() => {
    const routes = pageRoutes(deletingPage.value === null ? [] : [deletingPage.value])
    return (files.navLinks ?? []).filter(link => link.to !== null && routes.includes(link.to)).map(link => link.title ?? link.to)
  })

  // 開啟時向服務取得修改。無法刪除時顯示原因並關閉
  watch(deletingPage, async path => {
    deletion.value = null
    saving.value = false
    if (path === null) {
      return
    }
    try {
      const result = await planPageDeletion(path)
      if (deletingPage.value === path) {
        deletion.value = result
      }
    } catch (error) {
      files.message = (error as Error).message
      open.value = false
    }
  })

  function blocksText (titles: readonly string[]): string {
    return titles.map(title => `「${title}」`).join('、')
  }

  async function remove (): Promise<void> {
    if (deletion.value === null) {
      return
    }
    saving.value = true
    const removed = await pages.remove(deletion.value)
    saving.value = false
    if (removed) {
      open.value = false
    }
  }
</script>

<template>
  <v-dialog v-model="open" max-width="520" :persistent="saving">
    <v-card :title="`刪除頁面 ${location}`">
      <v-card-text class="text-body-medium">
        <v-progress-linear v-if="deletion === null" indeterminate />

        <template v-else>
          <div class="d-flex flex-column ga-3">
            <div v-if="childLists.length > 0">
              <p>下列子表區塊一併移除：</p>

              <ul class="delete-page-dialog__list">
                <li v-for="item in childLists" :key="item.file">
                  {{ files.locationOf(item.file) }}中的{{ blocksText(item.titles) }}區塊
                </li>
              </ul>
            </div>

            <div v-if="tabs.length > 0">
              <p>下列頁籤一併移除：</p>

              <ul class="delete-page-dialog__list">
                <li v-for="item in tabs" :key="item.file">
                  {{ files.locationOf(item.file) }}中的{{ blocksText(item.titles) }}頁籤
                </li>
              </ul>
            </div>

            <div v-if="navTitles.length > 0">
              <p>下列導覽項目一併刪除：</p>

              <ul class="delete-page-dialog__list">
                <li v-for="(navTitle, index) in navTitles" :key="index">導覽中的「{{ navTitle }}」</li>
              </ul>
            </div>

            <div v-if="deletion.importers.length > 0">
              <p>下列檔案匯入此頁，請自行修改：</p>

              <ul class="delete-page-dialog__list">
                <li v-for="file in deletion.importers" :key="file">{{ files.locationOf(file) }}</li>
              </ul>
            </div>
          </div>

          <p class="mt-2 text-error">刪除後立即寫入，無法在編輯器中還原。</p>
        </template>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn :disabled="saving" text="取消" @click="open = false" />

        <v-btn
          color="error"
          :disabled="deletion === null"
          :loading="saving"
          text="刪除"
          @click="remove"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.delete-page-dialog__list {
  padding-left: 20px;
}
</style>
