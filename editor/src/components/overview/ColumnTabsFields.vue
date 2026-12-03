<script lang="ts" setup>
  import type { ColumnTabsInput, PageForm } from '@/composables/usePageForm'
  import { mdiArrowDown, mdiArrowUp } from '@mdi/js'
  import { computed } from 'vue'
  import { useTabCandidates } from '@/composables/useTabCandidates'
  import { PAGES_DIR } from '../../../shared/tableFiles'
  import { isTabListFor } from '../../../shared/tabPages'

  // 依欄位分頁籤：列出的表、欄位、各頁籤，以及頁籤列表來源
  const props = defineProps<{
    /** 頁籤頁的表單（usePageForm 的回傳值，以 reactive 包裝） */
    form: PageForm
    disabled: boolean
  }>()

  // 列表的選單中「新增列表」的值
  const NEW_LIST = '$new'

  const candidates = useTabCandidates()
  // 新增列表，以及所選的表與欄位的頁籤用列表。加入頁籤頁時只有複製原頁
  const listItems = computed(() => {
    const { origin } = props.form
    if (origin !== null) {
      return [{ value: NEW_LIST, title: '複製原頁', props: { subtitle: origin.path.slice(PAGES_DIR.length) } }]
    }
    const { table, column } = props.form.columnTabs
    const lists = table === null || column === null ? [] : (candidates.value ?? []).filter(candidate => isTabListFor(candidate, table, column))
    return [
      { value: NEW_LIST, title: '新增列表', props: { subtitle: '於之後的頁設定' } },
      ...lists.map(candidate => ({ value: candidate.path, title: candidate.title, props: { subtitle: candidate.path.slice(PAGES_DIR.length) } })),
    ]
  })
  const type = computed(() => props.form.tabColumn?.type ?? null)

  function editChoices (choices: ColumnTabsInput['choices']): void {
    props.form.editColumnTabs({ choices })
  }

  const allChecked = computed(() => props.form.columnTabs.choices.every(choice => choice.checked))
  const someChecked = computed(() => props.form.columnTabs.choices.some(choice => choice.checked))

  function checkAll (checked: boolean | null): void {
    editChoices(props.form.columnTabs.choices.map(choice => ({ ...choice, checked: checked === true })))
  }

  function check (index: number, checked: boolean | null): void {
    editChoices(props.form.columnTabs.choices.map((choice, at) => at === index ? { ...choice, checked: checked === true } : choice))
  }

  function move (index: number, offset: -1 | 1): void {
    const list = [...props.form.columnTabs.choices]
    const [item] = list.splice(index, 1)
    list.splice(index + offset, 0, item!)
    editChoices(list)
  }

  function editName (index: 0 | 1, value: string): void {
    const names: [string, string] = [...props.form.columnTabs.names]
    names[index] = value
    props.form.editColumnTabs({ names })
  }

  function selectList (value: string | null): void {
    props.form.editColumnTabs({ list: value === null || value === NEW_LIST ? null : value })
  }
</script>

<template>
  <div class="column-tabs-fields">
    <!-- 加入頁籤頁時，表與頁籤列表來源固定 -->
    <v-select
      density="compact"
      :disabled="disabled || form.origin !== null"
      hide-details
      :items="form.tabTableItems"
      label="表"
      :model-value="form.columnTabs.table"
      variant="outlined"
      @update:model-value="form.selectTabTable"
    />

    <v-select
      density="compact"
      :disabled="disabled || form.columnTabs.table === null"
      hide-details
      :items="form.tabColumnItems"
      label="欄位"
      :model-value="form.columnTabs.column"
      variant="outlined"
      @update:model-value="form.selectTabColumn"
    />

    <!-- select：勾選並排列選項。全選勾選或取消全部的選項，只勾選部分時為不確定 -->
    <template v-if="type === 'select'">
      <v-checkbox
        density="compact"
        :disabled="disabled"
        hide-details
        :indeterminate="someChecked && !allChecked"
        label="全選"
        :model-value="allChecked"
        @update:model-value="checkAll"
      />

      <div v-for="(choice, index) in form.columnTabs.choices" :key="choice.value" class="column-tabs-fields__choice">
        <v-checkbox
          density="compact"
          :disabled="disabled"
          hide-details
          :label="choice.value"
          :model-value="choice.checked"
          @update:model-value="checked => check(index, checked)"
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
          :disabled="disabled || index === form.columnTabs.choices.length - 1"
          :icon="mdiArrowDown"
          size="small"
          variant="text"
          @click="move(index, 1)"
        />
      </div>
    </template>

    <!-- boolean：是與否各一個頁籤 -->
    <div v-else-if="type === 'boolean'" class="column-tabs-fields__names">
      <v-text-field
        autocomplete="off"
        density="compact"
        :disabled="disabled"
        hide-details
        label="是的頁籤名稱"
        :model-value="form.columnTabs.names[0]"
        variant="outlined"
        @update:model-value="value => editName(0, value)"
      />

      <v-text-field
        autocomplete="off"
        density="compact"
        :disabled="disabled"
        hide-details
        label="否的頁籤名稱"
        :model-value="form.columnTabs.names[1]"
        variant="outlined"
        @update:model-value="value => editName(1, value)"
      />
    </div>

    <v-select
      density="compact"
      :disabled="disabled || form.columnTabs.column === null || form.origin !== null"
      hide-details
      :items="listItems"
      label="頁籤列表來源"
      :loading="candidates === null"
      :model-value="form.columnTabs.list ?? NEW_LIST"
      variant="outlined"
      @update:model-value="selectList"
    />
  </div>
</template>

<style scoped>
.column-tabs-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.column-tabs-fields__choice {
  display: flex;
  align-items: center;
  gap: 8px;
}

.column-tabs-fields__choice > .v-checkbox {
  flex: 1 1 0;
}

.column-tabs-fields__names {
  display: flex;
  gap: 8px;
}
</style>
