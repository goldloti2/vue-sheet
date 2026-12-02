<!-- 選用：tab-list.vue 的各頁籤使用的 card 列表，複製到 src/pages/__table__/_ref/__Table__List.vue（_ref/ 不產生路由）
     以 select 欄位的值篩選。以 props 傳入條件，說明見 docs/topics/search.md 的「同一頁面中的多張表」。
     卡片的四層與動作的呈現見 docs/components/list/DataCard.md -->
<script lang="ts" setup>
  import type { RowOf } from '@/schema/types'
  import ListPage from '@/components/ui/page/ListPage.vue'
  import { useActions } from '@/composables/actions'
  import { useListPage } from '@/composables/page/useListPage'
  import { defineCardView } from '@/schema/view'

  // status：常用且意義固定的條件，定為專屬的 prop。match：須其他條件時使用。兩者合併套用
  const { status, match: extraMatch } = defineProps<{
    status?: string
    match?: Partial<RowOf<'__table__'>>
  }>()

  // match 於篩選與搜尋之前套用，也作為新增時的預設值。條件寫於函式內，prop 改變時才會重算
  const { rows, loading, error, selection, match } = useListPage('__table__', {
    match: () => ({ status, ...extraMatch }),
  })

  const { new: newAction, bulkDelete, edit, delete: remove } = useActions('__table__', { list: { selection, match } })

  // header 為第 1 層，body 為第 2、3 層，actions 為第 4 層（見 docs/components/list/DataCard.md）
  const view = defineCardView('__table__', {
    header: { title: 'name' },
    body: { subtitle: 'date', summary: 'amount' },
    actions: row => [{ ...edit(row), display: 'text' }, null, null, remove(row)],
  })
</script>

<template>
  <!-- FAB、多選與列表順序各自計算。置於 TabPage 中時，只有目前頁籤的列表生效 -->
  <ListPage
    :app-bar="[bulkDelete]"
    :error="error"
    :fab="[newAction]"
    item="card"
    :loading="loading"
    :row-to="row => `/__table__/${row.id}`"
    :rows="rows"
    :selection="selection"
    table="__table__"
    :view="view"
  />
</template>
