<script lang="ts" setup generic="Row extends object">
  import type { FieldActions, RowAction } from '@/composables/actions/useTableActions'
  import type { DetailFieldLayout } from '@/config/app'
  import type { TableKey } from '@/schema'
  import type { RowKey } from '@/schema/types'
  import type { RowView } from '@/schema/view'
  import { computed, watch } from 'vue'
  import { Touch as vTouch } from 'vuetify/directives'
  import PageActions from '@/components/ui/page/PageActions.vue'
  import PageState from '@/components/ui/page/PageState.vue'
  import DataDetail from '@/components/ui/record/DataDetail.vue'
  import DetailHeader from '@/components/ui/record/DetailHeader.vue'
  import RecordNav from '@/components/ui/record/RecordNav.vue'
  import { bindActions } from '@/composables/actions/useTableActions'
  import { useSiblingNav } from '@/composables/navigation/useListOrder'
  import { useDashboardPanel } from '@/composables/shell/useDashboardLinks'
  import { usePanelFullPage, usePanelVisible } from '@/composables/shell/usePanelActive'

  defineSlots<{
    // 欄位下方額外放置的內容。兩個 slot 皆於資料取得後才顯示，row 不會是 null
    default?: (props: { row: Row }) => unknown
    // 欄位上方額外放置的內容，用於子表為主體的頁面
    top?: (props: { row: Row }) => unknown
  }>()

  const props = defineProps<{
    table: TableKey
    id: string
    row: Row | null
    loading?: boolean
    error?: string | null
    // 這一頁的欄位順序，覆寫 schema 的 detailOrder（見 DataDetail）
    order?: readonly RowKey<Row>[]
    // 欄位 key → 動作，每一欄一個（見 DataDetail）
    fieldActions?: FieldActions<Row>
    // 快速編輯的欄位：直接顯示為輸入元件，修改後即寫入（見 DataDetail）
    editable?: readonly RowKey<Row>[]
    // 右下角的 FAB，通常為編輯。以列為參數的動作綁定至目前的列，尚未載入時為 null
    fab?: readonly RowAction<Row>[]
    // App Bar 右側的動作，通常為刪除。綁定的規則與 fab 相同
    appBar?: readonly RowAction<Row>[]
    // 選用：整頁最上方的標頭區塊（defineView，見 DetailHeader）
    header?: RowView<Row>
    // 欄位的排法，覆寫 config/app.ts 的 detailFieldLayout（見 DetailField）
    layout?: DetailFieldLayout
  }>()

  const fabActions = computed(() => bindActions(props.fab, props.row))
  const appBarActions = computed(() => bindActions(props.appBar, props.row))

  // 左右滑動與 RecordNav 的箭頭使用同一份順序，只在整頁呈現時啟用，dashboard 的面板中停用
  const { swipe } = useSiblingNav(props.table, () => props.id)
  const fullPage = usePanelFullPage()

  // dashboard 的詳細面板沒有輸入時，只顯示欄位名稱，不顯示「找不到這一列」
  const panel = useDashboardPanel()
  const blank = computed(() => panel !== null && !props.id)

  // dashboard 的面板中，輸出顯示的那一列，沒有時為零列。頁籤中的詳細頁只在目前的頁籤時輸出，載入中不輸出
  const visible = usePanelVisible()
  if (panel) {
    watch([visible, () => props.loading, () => props.row ? props.id : null], ([isVisible, loading, shownId]) => {
      if (isVisible && !loading) {
        panel.show(props.table, shownId ? [shownId] : [])
      }
    }, { immediate: true })
  }
</script>

<template>
  <div v-touch="fullPage ? swipe : {}" :class="{ 'detail-page--full': fullPage }">
    <DataDetail
      v-if="blank"
      :layout="layout"
      :order="order"
      :row="null"
      :table="table"
    />

    <PageState v-else :empty="!row" :error="error" :loading="loading">
      <!-- PageState 已擋下 null，此層只用於縮小型別 -->
      <template v-if="row">
        <DetailHeader v-if="header" :row="row" :view="header" />

        <slot name="top" :row="row" />

        <DataDetail
          :editable="editable"
          :field-actions="fieldActions"
          :layout="layout"
          :order="order"
          :row="row"
          :table="table"
        />

        <!-- 這張表額外放置的內容，例如子表、說明、圖表 -->
        <slot :row="row" />
      </template>
    </PageState>

    <RecordNav v-if="fullPage" :id="id" :table="table" />

    <PageActions :app-bar="appBarActions" :fab="fabActions" />
  </div>
</template>

<style scoped>
/* 整頁時至少為 App Bar 與底部之間的高度，左右滑動在整個內容區有效 */
.detail-page--full {
  min-height: calc(100dvh - var(--v-layout-top, 0px) - var(--v-layout-bottom, 0px));
}
</style>
