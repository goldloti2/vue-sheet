import type { ChildBlockRequest, NewPageRequest } from '../../shared/pageFiles'
import type { PageForm, PageFormSource, PagePart } from './usePageForm'
import { computed, reactive, shallowRef, watch } from 'vue'
import { defaultPageTitle } from '../../shared/pageFiles'
import { usePageForm } from './usePageForm'

/** 小視窗的一頁：一個頁面的第一頁（basic）或第二頁（content） */
export interface PageStep {
  form: PageForm
  part: PagePart
}

// 新增頁面的小視窗的各頁：先為要新增的頁面，再為詳細頁勾選的每個新的展開頁，每個頁面兩頁
export function useNewPageForms (source: PageFormSource, options: { paused: () => boolean }) {
  const main = reactive(usePageForm(source, options))
  // 新的展開頁的表單，依子表區塊的順序
  const children = shallowRef<readonly { key: string, form: PageForm }[]>([])
  // 目前的頁，0 為第一頁
  const step = shallowRef(0)

  // 第一頁的檔名與前面各頁的展開頁的檔名
  function namesBefore (key: string): string[] {
    const list = children.value
    const index = list.findIndex(entry => entry.key === key)
    return [main.name, ...list.slice(0, index === -1 ? list.length : index).map(entry => entry.form.name)]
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
        takenNames: () => namesBefore(item.key),
      }))
      added.push(form)
      return { key: item.key, form }
    })
    for (const form of added) {
      form.reset()
    }
  }, { flush: 'sync' })

  const pages = computed<PageForm[]>(() => [main, ...children.value.map(entry => entry.form)])
  // 每個頁面兩頁：第一頁為表、檔名與標題，第二頁為示意圖或圖表
  const steps = computed<PageStep[]>(() => pages.value.flatMap(form => [{ form, part: 'basic' as const }, { form, part: 'content' as const }]))
  const current = computed(() => steps.value[step.value] ?? { form: main, part: 'basic' as const })
  const currentValid = computed(() => current.value.part === 'basic' ? current.value.form.basicValid : current.value.form.contentValid)
  const last = computed(() => step.value >= steps.value.length - 1)
  const valid = computed(() => pages.value.every(page => page.valid))

  function reset (): void {
    main.reset()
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

  /** 送出的請求。詳細頁的子表區塊依勾選框的順序，已有展開頁的項目使用 [id]/子表.vue */
  function requestOf (): NewPageRequest {
    if (main.kind !== 'detail') {
      return main.requestOf()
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

  return { main, children, step, pages, steps, current, currentValid, last, valid, reset, next, back, requestOf }
}
