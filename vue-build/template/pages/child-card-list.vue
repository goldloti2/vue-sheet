<!-- 選用：以 card 呈現的子表展開頁，同樣複製到 src/pages/__parent__/[id]/__table__.vue（檔名可自訂）→ /__parent__/:id/__table__
     __parent__ 為父表，__table__ 為子表，__ref__ 為子表指向父表的 ref 欄位的 key
     卡片的四層與動作的呈現見 docs/components/list/DataCard.md。子表區塊的擺放見 docs/components/page/ChildList.md -->
<route lang="json5">
{ meta: { title: '子表' } }
</route>

<script lang="ts" setup>
  import ListPage from '@/components/ui/page/ListPage.vue'
  import { useActions } from '@/composables/actions'
  import { useRecordPage } from '@/composables/page/useRecordPage'
  import { defineCardView } from '@/schema/view'

  // 讀取父列，子列取自 store 掛上的 $子表_欄位key getter（依子表的 defaultSort 排序）
  const { id, row, loading, error } = useRecordPage('__parent__')

  // 於此新增的子列預設屬於此父列。子表區塊中為「展開」旁的按鈕
  const { new: newAction, edit, delete: remove } = useActions('__table__', { defaults: () => ({ __ref__: id.value }) })

  // header 為第 1 層，body 為第 2、3 層，actions 為第 4 層（見 docs/components/list/DataCard.md）
  const view = defineCardView('__table__', {
    header: { title: 'name' },
    body: { subtitle: 'date', summary: 'amount' },
    actions: child => [{ ...edit(child), display: 'text' }, null, null, remove(child)],
  })
</script>

<template>
  <ListPage
    :error="error"
    :fab="[newAction]"
    item="card"
    :loading="loading"
    :row-to="child => `/__table__/${child.id}`"
    :rows="row?.$__table_____ref__ ?? []"
    table="__table__"
    :view="view"
  />
</template>
