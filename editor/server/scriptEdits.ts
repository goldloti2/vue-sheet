// <script> 中的文字修改：找出呼叫、行的縮排、在物件中加上一項，以及套用多處修改
import type { TypeScript } from './vueBuild.ts'
import type TS from 'typescript'

/** 以 insert 取代 start 至 end 的文字 */
export interface Edit {
  start: number
  end: number
  insert: string
}

/** 程式中呼叫 name 的地方 */
export function callsOf (ts: TypeScript, source: TS.SourceFile, name: string): TS.CallExpression[] {
  const found: TS.CallExpression[] = []
  const visit = (node: TS.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name) {
      found.push(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

/** pos 所在的行的縮排 */
export function indentAt (text: string, pos: number): string {
  return /^[ \t]*/.exec(text.slice(text.lastIndexOf('\n', pos - 1) + 1))![0]
}

/** 空的 { } 中寫入唯一的一項 */
export function onlyItemEdit (start: number, end: number, item: string): Edit {
  return { start: start + 1, end: end - 1, insert: ` ${item} ` }
}

/** 在物件的 { 之後加上第一項。{ 之後換行時另起一行，縮排與原本的第一行相同 */
export function firstItemEdit (text: string, node: TS.ObjectLiteralExpression, source: TS.SourceFile, item: string): Edit {
  const open = node.getStart(source)
  if (node.properties.length === 0) {
    return onlyItemEdit(open, node.end, item)
  }
  const first = open + 1 + text.slice(open + 1).search(/\S/)
  const multiline = text.slice(open, first).includes('\n')
  return { start: open + 1, end: open + 1, insert: multiline ? `\n${indentAt(text, first)}${item},` : ` ${item},` }
}

/** 依位置由後往前套用。各處修改的範圍不可重疊 */
export function applyEdits (text: string, edits: readonly Edit[]): string {
  return edits.toSorted((a, b) => b.start - a.start)
    .reduce((current, edit) => current.slice(0, edit.start) + edit.insert + current.slice(edit.end), text)
}
