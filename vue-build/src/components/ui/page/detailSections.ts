// 詳細頁的欄位區與區塊的排列，純函數。DetailPage 依結果輸出 DataDetail 與 slot（見 DetailPage.md 的「順序的決定方式」）

// 一段連續的欄位，或一個區塊（slot 名稱）
export type DetailSection<Key extends string> = { kind: 'fields', keys: Key[] } | { kind: 'block', slot: string }

// 順序中的區塊對應的 slot 名稱：$子表_欄位key 為同名的 slot，#名稱 為 slot 名稱。欄位為 null
function slotOf (key: string): string | null {
  if (key.startsWith('$')) {
    return key
  }
  return key.startsWith('#') ? key.slice(1) : null
}

// slots 依撰寫的順序。沒有 slot 的區塊略過，前後的欄位合為一段。未列入的 slot 依撰寫的順序接在最後，default 最後
export function detailSections<Key extends string> (order: readonly Key[], slots: readonly string[]): DetailSection<Key>[] {
  const sections: DetailSection<Key>[] = []
  const placed = new Set<string>()

  const addBlock = (slot: string) => {
    if (!placed.has(slot)) {
      placed.add(slot)
      sections.push({ kind: 'block', slot })
    }
  }

  for (const key of order) {
    const slot = slotOf(key)
    if (slot === null) {
      const last = sections.at(-1)
      if (last?.kind === 'fields') {
        last.keys.push(key)
      } else {
        sections.push({ kind: 'fields', keys: [key] })
      }
    } else if (slot !== 'default' && slots.includes(slot)) {
      addBlock(slot)
    }
  }

  for (const slot of slots) {
    if (slot !== 'default') {
      addBlock(slot)
    }
  }
  if (slots.includes('default')) {
    addBlock('default')
  }
  return sections
}
