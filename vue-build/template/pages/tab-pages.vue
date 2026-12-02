<!-- 選用：各頁籤為一個現有的頁面或引用畫面的頁籤頁，複製到 src/pages/__table__/檔名.vue，或獨立頁面的資料夾
     各頁籤的元素各自以 v-if 比對頁籤，不使用 v-else。頁籤的名稱同時寫在 tabs 與 v-if 中。
     搜尋、篩選與排序由 TabPage 統一登記並跨頁籤共用，見 docs/components/panel/TabPage.md -->
<route lang="json5">
{ meta: { title: '範本' } }
</route>

<script lang="ts" setup>
  import TabPage from '@/components/ui/panel/TabPage.vue'
  // 既有的頁面以元件 import，其 <route> 不生效
  import __Table__List from '@/pages/__table__/_ref/__Table__List.vue'
  import __Table__Chart from '@/pages/__table__/chart.vue'
</script>

<template>
  <TabPage :tabs="['列表', '圖表']">
    <template #default="{ tab }">
      <__Table__List v-if="tab === '列表'" />
      <__Table__Chart v-if="tab === '圖表'" />
    </template>
  </TabPage>
</template>
