import { describe, expect, it } from 'vitest'
import { detailSections } from '@/components/ui/page/detailSections'

describe('detailSections', () => {
  it('沒有區塊時，所有欄位為一段', () => {
    expect(detailSections(['a', 'b'], [])).toEqual([{ kind: 'fields', keys: ['a', 'b'] }])
  })

  it('$子表_欄位key 對應同名的 slot，置於順序中的位置', () => {
    expect(detailSections(['a', '$child_parent', 'b'], ['$child_parent'])).toEqual([
      { kind: 'fields', keys: ['a'] },
      { kind: 'block', slot: '$child_parent' },
      { kind: 'fields', keys: ['b'] },
    ])
  })

  it('#名稱 對應 slot 名稱', () => {
    expect(detailSections(['#memo', 'a'], ['memo'])).toEqual([
      { kind: 'block', slot: 'memo' },
      { kind: 'fields', keys: ['a'] },
    ])
  })

  it('沒有 slot 的區塊略過，前後的欄位合為一段', () => {
    expect(detailSections(['a', '$child_parent', '#memo', 'b'], [])).toEqual([{ kind: 'fields', keys: ['a', 'b'] }])
  })

  it('未列入順序的 slot 依撰寫的順序接在最後，default 最後', () => {
    expect(detailSections(['a', '$second_parent'], ['default', 'memo', '$first_parent', '$second_parent'])).toEqual([
      { kind: 'fields', keys: ['a'] },
      { kind: 'block', slot: '$second_parent' },
      { kind: 'block', slot: 'memo' },
      { kind: 'block', slot: '$first_parent' },
      { kind: 'block', slot: 'default' },
    ])
  })

  it('同一個區塊列入兩次時只放第一次的位置', () => {
    expect(detailSections(['$child_parent', 'a', '$child_parent'], ['$child_parent'])).toEqual([
      { kind: 'block', slot: '$child_parent' },
      { kind: 'fields', keys: ['a'] },
    ])
  })

  it('順序中的 #default 不改變 default 的位置', () => {
    expect(detailSections(['#default', 'a'], ['default'])).toEqual([
      { kind: 'fields', keys: ['a'] },
      { kind: 'block', slot: 'default' },
    ])
  })
})
