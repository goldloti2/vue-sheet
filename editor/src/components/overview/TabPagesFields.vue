<script lang="ts" setup>
  import type { TabRow } from '@/composables/usePageForm'
  import { mdiArrowDown, mdiArrowUp, mdiDeleteOutline, mdiPlus } from '@mdi/js'
  import { computed } from 'vue'
  import { useTabCandidates } from '@/composables/useTabCandidates'
  import { PAGES_DIR } from '../../../shared/tableFiles'

  // 頁籤頁的頁籤：每一行為一個現有的頁面與頁籤的名稱
  defineProps<{
    disabled: boolean
  }>()

  const tabs = defineModel<readonly TabRow[]>('tabs', { required: true })

  const candidates = useTabCandidates()
  const pageItems = computed(() => (candidates.value ?? []).map(candidate => ({
    value: candidate.path,
    title: candidate.title,
    props: { subtitle: candidate.path.slice(PAGES_DIR.length) },
  })))

  function update (index: number, patch: Partial<TabRow>): void {
    tabs.value = tabs.value.map((item, at) => at === index ? { ...item, ...patch } : item)
  }

  // 使用者修改名稱之前，名稱跟隨所選的頁面
  function selectPage (index: number, page: string | null): void {
    const title = candidates.value?.find(candidate => candidate.path === page)?.title ?? ''
    update(index, tabs.value[index]!.named ? { page } : { page, name: title })
  }

  function editName (index: number, name: string): void {
    update(index, { name, named: name !== '' })
  }

  function move (index: number, offset: -1 | 1): void {
    const list = [...tabs.value]
    const [item] = list.splice(index, 1)
    list.splice(index + offset, 0, item!)
    tabs.value = list
  }

  function remove (index: number): void {
    tabs.value = tabs.value.filter((_item, at) => at !== index)
  }

  function add (): void {
    tabs.value = [...tabs.value, { page: null, name: '', named: false }]
  }
</script>

<template>
  <div class="tab-pages-fields">
    <div v-for="(item, index) in tabs" :key="index" class="tab-pages-fields__row">
      <v-select
        density="compact"
        :disabled="disabled"
        hide-details
        :items="pageItems"
        label="頁面"
        :loading="candidates === null"
        :model-value="item.page"
        variant="outlined"
        @update:model-value="(page: string | null) => selectPage(index, page)"
      />

      <v-text-field
        autocomplete="off"
        class="tab-pages-fields__name"
        density="compact"
        :disabled="disabled"
        hide-details
        label="頁籤名稱"
        :model-value="item.name"
        variant="outlined"
        @update:model-value="name => editName(index, name)"
      />

      <v-btn
        aria-label="上移"
        :disabled="disabled || index === 0"
        :icon="mdiArrowUp"
        size="small"
        variant="text"
        @click="move(index, -1)"
      />

      <v-btn
        aria-label="下移"
        :disabled="disabled || index === tabs.length - 1"
        :icon="mdiArrowDown"
        size="small"
        variant="text"
        @click="move(index, 1)"
      />

      <v-btn
        aria-label="刪除頁籤"
        :disabled="disabled"
        :icon="mdiDeleteOutline"
        size="small"
        variant="text"
        @click="remove(index)"
      />
    </div>

    <v-btn
      class="tab-pages-fields__add"
      :disabled="disabled"
      :prepend-icon="mdiPlus"
      size="small"
      text="新增頁籤"
      variant="text"
      @click="add"
    />
  </div>
</template>

<style scoped>
.tab-pages-fields {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tab-pages-fields__row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tab-pages-fields__name {
  width: 160px;
  flex: none;
}

.tab-pages-fields__add {
  align-self: flex-start;
}
</style>
