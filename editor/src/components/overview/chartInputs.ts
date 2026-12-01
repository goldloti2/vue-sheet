// 圖表的小視窗共用的輸入：選填的數字與千分位的選單

/** 選填的數字的輸入框的內容。null 為空白 */
export function countText (value: number | null): string {
  return value === null ? '' : String(value)
}

/** 輸入框的內容。空白為 null，檢查交給 chartError */
export function parseCount (text: string | null): number | null {
  const trimmed = text?.trim() ?? ''
  return trimmed === '' ? null : Number(trimmed)
}

type SeparatorChoice = 'column' | 'on' | 'off'

/** 千分位：依欄位的設定（不寫入）、加或不加 */
export const SEPARATOR_ITEMS: readonly { value: SeparatorChoice, title: string }[] = [
  { value: 'column', title: '依欄位' },
  { value: 'on', title: '加' },
  { value: 'off', title: '不加' },
]

export function separatorChoice (value: boolean | null): SeparatorChoice {
  if (value === null) {
    return 'column'
  }
  return value ? 'on' : 'off'
}

export function separatorValue (choice: SeparatorChoice): boolean | null {
  return choice === 'column' ? null : choice === 'on'
}
