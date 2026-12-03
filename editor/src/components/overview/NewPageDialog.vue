<script lang="ts" setup>
  import { computed, shallowRef, watch } from 'vue'
  import { useNewPageForms } from '@/composables/useNewPageForms'
  import { usePageDialogs } from '@/composables/usePageDialogs'
  import { usePageFiles } from '@/composables/usePageFiles'
  import { useFilesStore } from '@/stores/files'
  import PageFormFields from './PageFormFields.vue'

  const open = defineModel<boolean>({ required: true })

  defineProps<{
    /** 檔案區的寬度，小視窗至多與它同寬 */
    maxWidth: number
  }>()

  const files = useFilesStore()
  const pages = usePageFiles()
  const { newPageOrigin } = usePageDialogs()

  const saving = shallowRef(false)
  const forms = useNewPageForms(files, { paused: () => saving.value })
  const { main, step } = forms

  // 開啟時清空上次的輸入。由工具列加入頁籤頁時帶入原頁，關閉時清除
  watch(open, value => {
    if (value) {
      saving.value = false
      forms.reset(newPageOrigin.value)
    } else {
      newPageOrigin.value = null
    }
  })

  // 有網址的列表、圖表與頁籤頁須另外加入導覽。取代原頁時沿用原頁的網址
  const routed = computed(() => ['list', 'chart', 'tabs'].includes(main.kind) && !main.reference && !main.replacing)
  // 取代原頁時，匯入原頁的檔案改為匯入新的列表
  const retargeted = computed(() => main.replacing ? main.origin?.importers ?? [] : [])

  // 標題加上頁數
  const title = computed(() => `${main.origin ? '加入頁籤頁' : '新增頁面'}（${step.value + 1}/${forms.steps.value.length}）`)

  // 不是最後一頁時，前往下一頁
  async function submit (): Promise<void> {
    if (!forms.last.value) {
      forms.next()
      return
    }
    if (!forms.valid.value || saving.value) {
      return
    }
    saving.value = true
    const created = await pages.create(forms.requestOf(), [...retargeted.value])
    // 建立成功時維持建立中直到關閉，小視窗淡出時內容不變
    if (created) {
      open.value = false
    } else {
      saving.value = false
    }
  }
</script>

<template>
  <v-dialog v-model="open" :max-width="maxWidth" :persistent="saving" scrollable>
    <v-card class="editor-compact-inputs" :title="title">
      <!-- 可捲動的內容區裁掉超出上緣的部分，上方須留空間給第一個欄位的浮動標籤 -->
      <v-card-text class="new-page-dialog__fields pt-2">
        <PageFormFields
          :key="step"
          :disabled="saving"
          :form="forms.current.value.form"
          :part="forms.current.value.part"
          @submit="submit"
        />

        <template v-if="forms.last.value">
          <p class="text-body-small text-medium-emphasis">{{ routed ? '建立後立即寫入。入口須在「導覽」中加入。' : '建立後立即寫入。' }}</p>

          <div v-if="retargeted.length > 0" class="text-body-small text-medium-emphasis">
            <p>下列檔案改為匯入新的列表：</p>

            <ul class="new-page-dialog__list">
              <li v-for="file in retargeted" :key="file">{{ files.locationOf(file) }}</li>
            </ul>
          </div>
        </template>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn :disabled="saving" text="取消" @click="open = false" />

        <v-btn v-if="step > 0" :disabled="saving" text="上一頁" @click="forms.back" />

        <v-btn
          v-if="!forms.last.value"
          color="primary"
          :disabled="!forms.currentValid.value"
          text="下一頁"
          @click="forms.next"
        />

        <v-btn
          v-else
          color="primary"
          :disabled="!forms.valid.value"
          :loading="saving"
          text="新增"
          @click="submit"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.new-page-dialog__fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.new-page-dialog__list {
  padding-left: 20px;
}
</style>
