<script lang="ts" setup>
  import { computed, shallowRef, watch } from 'vue'
  import { useNewPageForms } from '@/composables/useNewPageForms'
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

  const saving = shallowRef(false)
  const forms = useNewPageForms(files, { paused: () => saving.value })
  const { main, step } = forms

  // 開啟時清空上次的輸入
  watch(open, value => {
    if (value) {
      saving.value = false
      forms.reset()
    }
  })

  // 有網址的列表、圖表與頁籤頁須另外加入導覽
  const routed = computed(() => ['list', 'chart', 'tabs'].includes(main.kind) && !main.reference)

  // 標題加上頁數
  const title = computed(() => `新增頁面（${step.value + 1}/${forms.steps.value.length}）`)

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
    const created = await pages.create(forms.requestOf())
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

        <p v-if="forms.last.value" class="text-body-small text-medium-emphasis">{{ routed ? '建立後立即寫入。入口須在「導覽」中加入。' : '建立後立即寫入。' }}</p>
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
</style>
