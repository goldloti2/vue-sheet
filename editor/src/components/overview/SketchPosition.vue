<script lang="ts" setup>
  import type { ViewPosition } from '../../../shared/pageFiles'
  import { computed, shallowRef } from 'vue'

  // 示意圖中的一個位置：按下時以選單選擇欄位
  const props = defineProps<{
    position: ViewPosition
    /** 可以選的欄位 */
    options: readonly { key: string, label: string }[]
    /** 所選欄位的 key。留空時為 undefined */
    selected: string | undefined
    disabled: boolean
    /** 在示意圖的格線中的區域名稱 */
    area: string
  }>()

  const emit = defineEmits<{
    select: [key: string | null]
  }>()

  const menuOpen = shallowRef(false)

  const selectedLabel = computed(() => props.options.find(option => option.key === props.selected)?.label ?? null)
  const tooltip = computed(() => selectedLabel.value === null ? props.position.label : `${props.position.label}：${selectedLabel.value}`)
</script>

<template>
  <v-menu v-model="menuOpen" :disabled="disabled" max-height="320">
    <template #activator="{ props: activator }">
      <button
        v-bind="activator"
        :aria-label="tooltip"
        class="sketch-position"
        :class="{
          'sketch-position--image': position.image,
          'sketch-position--empty': selectedLabel === null,
          'sketch-position--open': menuOpen,
        }"
        :disabled="disabled"
        :style="{ gridArea: area }"
        :title="tooltip"
        type="button"
      >
        <span class="sketch-position__name">{{ position.label }}</span>
        <span class="sketch-position__value">{{ selectedLabel }}</span>
      </button>
    </template>

    <v-list density="compact">
      <v-list-subheader>{{ position.label }}</v-list-subheader>

      <v-list-item
        v-for="option in options"
        :key="option.key"
        :active="option.key === selected"
        color="primary"
        :subtitle="option.key"
        :title="option.label"
        @click="emit('select', option.key)"
      />

      <v-list-item v-if="selected !== undefined" title="（空白）" @click="emit('select', null)" />
    </v-list>
  </v-menu>
</template>

<style scoped>
/* 外觀與 outlined 欄位相同：位置的名稱浮在框線上 */
.sketch-position {
  position: relative;
  min-width: 0;
  min-height: 36px;
  padding: 6px 8px;
  border: 1px solid rgba(var(--v-border-color), 0.4);
  border-radius: 4px;
  color: inherit;
  text-align: start;
  cursor: pointer;
}

.sketch-position:disabled {
  cursor: default;
  opacity: var(--v-disabled-opacity);
}

.sketch-position:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 1px;
}

.sketch-position__name {
  position: absolute;
  top: 0;
  left: 4px;
  max-width: calc(100% - 8px);
  overflow: hidden;
  padding-inline: 2px;
  transform: translateY(-50%);
  background: rgb(var(--v-theme-surface));
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
  font-size: 0.625rem;
  line-height: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sketch-position__value {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sketch-position--image {
  display: flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  justify-self: stretch;
  padding: 2px;
}

.sketch-position--image .sketch-position__value {
  max-width: 100%;
}

/* 留空的位置 */
.sketch-position--empty {
  border-style: dashed;
}

.sketch-position--open {
  border-color: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-primary));
}

.sketch-position--open .sketch-position__name {
  color: rgb(var(--v-theme-primary));
}
</style>
