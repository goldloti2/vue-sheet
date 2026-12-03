import type { ChildBlockRequest, NewPageRequest, TabOrigin } from '../../shared/pageFiles'
import type { PageForm, PageFormSource, PagePart } from './usePageForm'
import { computed, reactive, shallowRef, watch } from 'vue'
import { defaultPageTitle } from '../../shared/pageFiles'
import { usePageForm } from './usePageForm'

/** 小視窗的一頁：一個頁面的第一頁（basic）或第二頁（content） */
export interface PageStep {
  form: PageForm
  part: PagePart
}

// 新增頁面的小視窗的各頁：先為要新增的頁面，再為詳細頁勾選的每個新的展開頁，或頁籤頁的新的頁籤用列表，每個頁面兩頁。複製原頁的頁籤用列表只有第一頁
export function useNewPageForms (source: PageFormSource, options: { paused: () => boolean }) {
  const main = reactive(usePageForm(source, options))
  // 新的展開頁的表單，依子表區塊的順序
  const children = shallowRef<readonly { key: string, form: PageForm }[]>([])
  // 新的頁籤用列表的表單與其表
  const tabList = shallowRef<{ table: string, form: PageForm } | null>(null)
  // 目前的頁，0 為第一頁
  const step = shallowRef(0)

  // 第一個頁面的檔案與前面各頁的展開頁的檔案
  function filesBefore (key: string): string[] {
    const list = children.value
    const index = list.findIndex(entry => entry.key === key)
    return [main.file, ...list.slice(0, index === -1 ? list.length : index).map(entry => entry.form.file)]
  }

  // 保留仍勾選的展開頁的內容，新勾選的展開頁為預設值。建立中不改變，新頁面寫入後子表的展開頁已存在
  watch(() => main.newBlocks, blocks => {
    if (options.paused()) {
      return
    }
    const before = new Map(children.value.map(entry => [entry.key, entry.form]))
    const added: PageForm[] = []
    children.value = blocks.map(item => {
      const kept = before.get(item.key)
      if (kept) {
        return { key: item.key, form: kept }
      }
      const form = reactive(usePageForm(source, {
        ...options,
        fixed: { table: main.table!, relation: item.relation },
        takenFiles: () => filesBefore(item.key),
      }))
      added.push(form)
      return { key: item.key, form }
    })
    for (const form of added) {
      form.reset()
    }
  }, { flush: 'sync' })

  // 依欄位分頁籤且新增列表時，列表的表
  const tabListTable = computed(() => main.kind === 'tabs' && main.tabSource === 'column' && main.columnTabs.list === null ? main.columnTabs.table : null)

  // 列表的表單。加入頁籤頁時複製原頁
  function createTabList (table: string): void {
    const form = reactive(usePageForm(source, { ...options, tabList: { table, origin: main.origin ?? undefined }, takenFiles: () => [main.file] }))
    form.reset()
    tabList.value = { table, form }
  }

  // 換表時，列表的表單改為新表的預設值。建立中不改變
  watch(tabListTable, table => {
    if (options.paused() || table === null || tabList.value?.table === table) {
      return
    }
    createTabList(table)
  }, { flush: 'sync' })

  const pages = computed<PageForm[]>(() => [
    main,
    ...children.value.map(entry => entry.form),
    ...tabList.value !== null && tabList.value.table === tabListTable.value ? [tabList.value.form] : [],
  ])
  // 每個頁面兩頁：第一頁為表、檔名與標題，第二頁為示意圖、圖表或頁籤。複製原頁的列表沒有第二頁
  const steps = computed<PageStep[]>(() => pages.value.flatMap(form => [
    { form, part: 'basic' as const },
    ...form.copied ? [] : [{ form, part: 'content' as const }],
  ]))
  const current = computed(() => steps.value[step.value] ?? { form: main, part: 'basic' as const })
  const currentValid = computed(() => current.value.part === 'basic' ? current.value.form.basicValid : current.value.form.contentValid)
  const last = computed(() => step.value >= steps.value.length - 1)
  const valid = computed(() => pages.value.every(page => page.valid))

  /** 清空輸入。origin 為加入頁籤頁的原頁 */
  function reset (origin: TabOrigin | null = null): void {
    tabList.value = null
    main.reset(origin)
    if (tabListTable.value !== null && tabList.value === null) {
      createTabList(tabListTable.value)
    }
    step.value = 0
  }

  function next (): void {
    if (currentValid.value && !last.value) {
      step.value += 1
    }
  }

  function back (): void {
    if (step.value > 0) {
      step.value -= 1
    }
  }

  /** 送出的請求。詳細頁的子表區塊依勾選框的順序，已有展開頁的項目使用 [id]/子表.vue。頁籤頁可一併新增頁籤用列表 */
  function requestOf (): NewPageRequest {
    if (main.kind !== 'detail') {
      const list = pages.value.find(form => form.tabList)
      return main.requestOf([], list ? list.tabListOf() : null)
    }
    const forms = new Map(children.value.map(entry => [entry.key, entry.form]))
    const blocks = main.blockItems.filter(item => item.checked).map((item): ChildBlockRequest => {
      const form = forms.get(item.key)
      if (form) {
        return form.blockOf()
      }
      const { child, ref } = item.relation
      return { child, ref, name: child, title: defaultPageTitle('child', source.tables[child]?.label ?? child), page: null }
    })
    return main.requestOf(blocks)
  }

  return { main, children, tabList, step, pages, steps, current, currentValid, last, valid, reset, next, back, requestOf }
}
