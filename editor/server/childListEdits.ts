import type { TypeScript } from './vueBuild.ts'
// 在詳細頁的 DetailPage 中加入子表區塊（ChildList 與其中的展開頁），以及兩者的匯入。刪除展開頁時移除區塊與匯入
import type TS from 'typescript'
import { pascalCase } from './templates.ts'
import { importFromVueBuild } from './vueBuild.ts'

const CHILD_LIST_MODULE = '@/components/ui/page/ChildList.vue'
// 新增的子表區塊的 slot 中，這一列的名稱
const SLOT_ROW = 'parent'

// @vue/compiler-dom 的節點種類
export const ELEMENT = 1
export const ATTRIBUTE = 6
export const DIRECTIVE = 7
// 元素的 tagType：<template>
export const TEMPLATE_TAG = 3

/** @vue/compiler-sfc，只列出此處用到的部分。位置皆為整個檔案中的位置 */
export interface SourceLocation {
  start: { offset: number }
  end: { offset: number }
  source: string
}

export interface TemplateProp {
  type: number
  name: string
  arg?: { content: string }
  exp?: { content: string, loc: SourceLocation }
  value?: { content: string }
}

export interface TemplateNode {
  type: number
  loc: SourceLocation
  tag?: string
  tagType?: number
  props?: TemplateProp[]
  children?: TemplateNode[]
  isSelfClosing?: boolean
}

export interface SfcParser {
  parse: (source: string) => {
    descriptor: {
      template: { ast?: TemplateNode, content: string } | null
      script: { loc: SourceLocation, content: string } | null
      scriptSetup: { loc: SourceLocation, content: string } | null
    }
  }
}

/** vue-build 的 vue/compiler-sfc */
export function loadSfcParser (vueBuildRoot: string): Promise<SfcParser> {
  return importFromVueBuild<SfcParser>(vueBuildRoot, 'vue/compiler-sfc')
}

export interface ChildListBlock {
  /** 詳細頁的表，「展開」前往 /表名/:id/檔名 */
  table: string
  /** 展開頁的檔名，不含 .vue，與詳細頁位於同一個資料夾 */
  name: string
  /** 區塊的標題 */
  title: string
  /** 區塊所在的具名 slot，即父列讀取子列的 getter（$子表_欄位key） */
  slot: string
}

/** 加入後的文字，或無法加入的原因 */
export type ChildListEdit = { ok: true, text: string } | { ok: false, reason: string }

export interface TextEdit {
  offset: number
  remove: number
  insert: string
}

export function elementsOf (node: TemplateNode, tag: string): TemplateNode[] {
  const own = node.type === ELEMENT && node.tag === tag ? [node] : []
  return [...own, ...(node.children ?? []).flatMap(child => elementsOf(child, tag))]
}

export function bindingOf (node: TemplateNode, name: string): string | null {
  const prop = node.props?.find(item => item.type === DIRECTIVE && item.name === 'bind' && item.arg?.content === name)
  return prop?.exp?.content ?? null
}

// <template #名稱> 或 <template v-slot:名稱>。default 另包括 <template v-slot>
export function slotTemplateOf (node: TemplateNode, name: string): TemplateNode | null {
  return node.children?.find(child => child.type === ELEMENT && child.tagType === TEMPLATE_TAG
    && child.props?.some(prop => prop.type === DIRECTIVE && prop.name === 'slot'
      && (prop.arg === undefined ? name === 'default' : prop.arg.content === name))) ?? null
}

export function defaultSlotOf (node: TemplateNode): TemplateNode | null {
  return slotTemplateOf(node, 'default')
}

// 位置所在的那一行的縮排
export function indentAt (text: string, offset: number): string {
  const start = text.lastIndexOf('\n', offset - 1) + 1
  return /^[ \t]*/.exec(text.slice(start))![0]
}

export function attributeText (value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
}

function blockText (block: ChildListBlock, component: string, childList: string, id: string, indent: string): string {
  return [
    `${indent}<${childList} title="${attributeText(block.title)}" :to="\`/${block.table}/\${${id}}/${block.name}\`">`,
    `${indent}  <${component} />`,
    `${indent}</${childList}>`,
  ].join('\n')
}

// 區塊外加一層具名 slot 的 <template>，scope 為 slot 參數的寫法
function slotText (slot: string, scope: string | null, block: string, indent: string): string {
  const open = scope === null ? `<template #${slot}>` : `<template #${slot}="${scope}">`
  return [`${indent}${open}`, block, `${indent}</template>`].join('\n')
}

// 在容器的結束標籤之前加入區塊。容器已有內容時，以空行隔開
function templateEdit (text: string, container: TemplateNode, block: string): TextEdit {
  const end = text.lastIndexOf('</', container.loc.end.offset)
  const lineStart = text.lastIndexOf('\n', end - 1) + 1
  const blank = (container.children ?? []).length > 0 ? '\n' : ''
  if (text.slice(lineStart, end).trim() === '') {
    return { offset: lineStart, remove: 0, insert: `${blank}${block}\n` }
  }
  return { offset: end, remove: 0, insert: `\n${blank}${block}\n${indentAt(text, container.loc.start.offset)}` }
}

// 自閉合的 DetailPage 改為一對標籤
function selfClosingEdit (text: string, node: TemplateNode, block: string): TextEdit {
  const close = node.loc.end.offset - '/>'.length
  return { offset: close, remove: '/>'.length, insert: `>\n${block}\n${indentAt(text, node.loc.start.offset)}</${node.tag}>` }
}

function bindingNames (ts: TypeScript, name: TS.BindingName): string[] {
  if (ts.isIdentifier(name)) {
    return [name.text]
  }
  return name.elements.flatMap(element => ts.isOmittedExpression(element) ? [] : bindingNames(ts, element.name))
}

// <script setup> 中最上層宣告的名稱
function topLevelNames (ts: TypeScript, source: TS.SourceFile): Set<string> {
  const names = new Set<string>()
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause
      if (clause?.name) {
        names.add(clause.name.text)
      }
      const bindings = clause?.namedBindings
      if (bindings && ts.isNamespaceImport(bindings)) {
        names.add(bindings.name.text)
      } else if (bindings) {
        for (const element of bindings.elements) {
          names.add(element.name.text)
        }
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        for (const name of bindingNames(ts, declaration.name)) {
          names.add(name)
        }
      }
    } else if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) && statement.name) {
      names.add(statement.name.text)
    }
  }
  return names
}

// ChildList 已匯入時的名稱
function childListImport (ts: TypeScript, source: TS.SourceFile): string | null {
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)
      && statement.moduleSpecifier.text === CHILD_LIST_MODULE && statement.importClause?.name) {
      return statement.importClause.name.text
    }
  }
  return null
}

// 匯入加在最後一個 import 之後，沒有 import 時加在最前面。順序由 ESLint 排列
function importEdit (ts: TypeScript, source: TS.SourceFile, contentStart: number, lines: readonly string[]): TextEdit {
  const imports = source.statements.filter(statement => ts.isImportDeclaration(statement))
  const first = source.statements[0]
  const indent = first ? indentAt(source.text, first.getStart(source)) : '  '
  const text = lines.map(line => `${indent}${line}\n`).join('')
  const last = imports.at(-1)
  if (last) {
    const lineEnd = source.text.indexOf('\n', last.end)
    return { offset: contentStart + (lineEnd === -1 ? source.text.length : lineEnd + 1), remove: 0, insert: lineEnd === -1 ? `\n${text}` : text }
  }
  const start = source.text.startsWith('\n') ? 1 : 0
  return { offset: contentStart + start, remove: 0, insert: start === 0 ? `\n${text}` : text }
}

/** 在詳細頁唯一的 DetailPage 的具名 slot（$子表_欄位key）最後加入子表區塊，並匯入 ChildList 與展開頁 */
export function addChildList (sfc: SfcParser, ts: TypeScript, text: string, block: ChildListBlock): ChildListEdit {
  const { descriptor } = sfc.parse(text)
  const script = descriptor.scriptSetup
  const ast = descriptor.template?.ast
  if (!script) {
    return { ok: false, reason: '詳細頁沒有 <script setup>。' }
  }
  if (!ast) {
    return { ok: false, reason: '詳細頁沒有 <template>。' }
  }
  const pages = elementsOf(ast, 'DetailPage')
  if (pages.length !== 1) {
    return { ok: false, reason: pages.length === 0 ? '詳細頁中沒有 DetailPage。' : `詳細頁中有 ${pages.length} 個 DetailPage。` }
  }
  const page = pages[0]!
  const id = bindingOf(page, 'id')
  if (id === null) {
    return { ok: false, reason: 'DetailPage 沒有 :id。' }
  }

  const source = ts.createSourceFile('detail.ts', script.content, ts.ScriptTarget.Latest, true)
  const names = topLevelNames(ts, source)
  const component = `${pascalCase(block.name)}Page`
  if (names.has(component)) {
    return { ok: false, reason: `詳細頁中已有名稱 ${component}。` }
  }
  const existing = childListImport(ts, source)
  if (existing === null && names.has('ChildList')) {
    return { ok: false, reason: '詳細頁中已有名稱 ChildList。' }
  }
  const childList = existing ?? 'ChildList'
  const imports = [
    ...existing === null ? [`import ChildList from '${CHILD_LIST_MODULE}'`] : [],
    `import ${component} from './${block.name}.vue'`,
  ]

  // 已有同名的 slot 時加在其中，以 :id 組成網址。否則在 DetailPage 的最後新增此 slot，以 slot 參數 parent 組成網址，parent 已被使用時改用 :id
  const slot = slotTemplateOf(page, block.slot)
  const container = slot ?? page
  const indent = `${indentAt(text, container.loc.start.offset)}  `
  const scoped = !names.has(SLOT_ROW)
  const blockLines = slot
    ? blockText(block, component, childList, id, indent)
    : slotText(block.slot, scoped ? `{ row: ${SLOT_ROW} }` : null, blockText(block, component, childList, scoped ? `${SLOT_ROW}.id` : id, `${indent}  `), indent)
  const edits = [
    page.isSelfClosing ? selfClosingEdit(text, page, blockLines) : templateEdit(text, container, blockLines),
    importEdit(ts, source, script.loc.start.offset, imports),
  ].toSorted((a, b) => b.offset - a.offset)
  const result = edits.reduce((current, edit) => current.slice(0, edit.offset) + edit.insert + current.slice(edit.offset + edit.remove), text)
  return { ok: true, text: result }
}

/** 移除後的文字與各區塊的標題，或不能移除 */
export type ChildListRemoval = { ok: true, text: string, titles: string[] } | { ok: false }

// 節點與其父節點
export function parentsOf (node: TemplateNode, parent: TemplateNode | null, map: Map<TemplateNode, TemplateNode | null>): Map<TemplateNode, TemplateNode | null> {
  map.set(node, parent)
  for (const child of node.children ?? []) {
    parentsOf(child, node, map)
  }
  return map
}

function attributeOf (node: TemplateNode, name: string): string | null {
  const prop = node.props?.find(item => item.type === ATTRIBUTE && item.name === name)
  return prop?.value?.content ?? bindingOf(node, name)
}

// 名稱在文字中出現的次數，不含較長的名稱的一部分
export function countName (text: string, name: string): number {
  return text.match(new RegExp(String.raw`(?<![\w$-])${name.replaceAll('$', String.raw`\$`)}(?![\w$-])`, 'g'))?.length ?? 0
}

export function identifierCount (ts: TypeScript, source: TS.SourceFile, name: string): number {
  let count = 0
  const visit = (node: TS.Node): void => {
    if (ts.isIdentifier(node) && node.text === name) {
      count += 1
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return count
}

// 範圍擴大為整行：前後只有空白時，包含行首的縮排與行尾的換行。blank 時，之前的空行或之後的空行一併刪除一行
export function lineRemoval (text: string, start: number, end: number, blank: boolean): TextEdit {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const lineEnd = text.indexOf('\n', end)
  if (lineEnd === -1 || text.slice(lineStart, start).trim() !== '' || text.slice(end, lineEnd).trim() !== '') {
    return { offset: start, remove: end - start, insert: '' }
  }
  let from = lineStart
  let to = lineEnd + 1
  if (blank) {
    const previous = text.lastIndexOf('\n', lineStart - 2) + 1
    const next = text.indexOf('\n', to)
    if (lineStart > 0 && text.slice(previous, lineStart).trim() === '') {
      from = previous
    } else if (next !== -1 && text.slice(to, next).trim() === '') {
      to = next + 1
    }
  }
  return { offset: from, remove: to - from, insert: '' }
}

// 重疊的刪除範圍合併為一個
export function mergeRemovals (edits: readonly TextEdit[]): TextEdit[] {
  const merged: TextEdit[] = []
  for (const edit of edits.toSorted((a, b) => a.offset - b.offset)) {
    const last = merged.at(-1)
    if (last && edit.offset <= last.offset + last.remove) {
      last.remove = Math.max(last.remove, edit.offset + edit.remove - last.offset)
    } else {
      merged.push({ ...edit })
    }
  }
  return merged
}

/** 移除以 specifier 匯入的元件所在的子表區塊與其匯入。不再有子表區塊時，ChildList 的匯入一併移除。元件有子表區塊以外的用法時不移除 */
export function removeChildList (sfc: SfcParser, ts: TypeScript, text: string, specifier: string): ChildListRemoval {
  const { descriptor } = sfc.parse(text)
  const script = descriptor.scriptSetup
  const ast = descriptor.template?.ast
  if (!script || !ast || descriptor.script) {
    return { ok: false }
  }
  const source = ts.createSourceFile('page.ts', script.content, ts.ScriptTarget.Latest, true)
  const imports = source.statements.filter((statement): statement is TS.ImportDeclaration => ts.isImportDeclaration(statement)
    && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === specifier)
  const declaration = imports[0]
  const component = declaration?.importClause?.name?.text
  const childList = childListImport(ts, source)
  if (imports.length !== 1 || component === undefined || declaration!.importClause!.namedBindings || childList === null) {
    return { ok: false }
  }

  // 元件的每一個用法皆為某個子表區塊唯一的子元素，且模板與 script 中沒有其他用法
  const parents = parentsOf(ast, null, new Map())
  const usages = elementsOf(ast, component)
  const blocks = usages.map(usage => parents.get(usage) ?? null)
  const isBlock = (block: TemplateNode | null, usage: TemplateNode) => block !== null && block.type === ELEMENT && block.tag === childList
    && (block.children ?? []).filter(child => child.type === ELEMENT).length === 1 && block.children!.includes(usage)
  const tagCount = usages.reduce((sum, usage) => sum + (usage.isSelfClosing ? 1 : 2), 0)
  if (usages.length === 0 || usages.some((usage, index) => !isBlock(blocks[index]!, usage))
    || countName(descriptor.template!.content, component) !== tagCount
    || identifierCount(ts, source, component) !== 1) {
    return { ok: false }
  }

  // slot 的 <template> 只有要移除的區塊時，整個 <template> 一併移除
  const removed = new Set(blocks)
  const targets = new Set(blocks.map(block => {
    const parent = parents.get(block!) ?? null
    const onlyBlocks = parent !== null && parent.type === ELEMENT && parent.tagType === TEMPLATE_TAG
      && (parent.children ?? []).every(child => removed.has(child))
    return onlyBlocks ? parent : block!
  }))
  const contentStart = script.loc.start.offset
  const removals = [
    ...[...targets].map(target => lineRemoval(text, target.loc.start.offset, target.loc.end.offset, true)),
    lineRemoval(text, contentStart + declaration!.getStart(source), contentStart + declaration!.end, false),
  ]
  // 移除後不再有子表區塊時，ChildList 的匯入一併移除
  const remaining = elementsOf(ast, childList).length - blocks.length
  const childListDeclaration = source.statements.find(statement => ts.isImportDeclaration(statement)
    && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === CHILD_LIST_MODULE)
  if (remaining === 0 && childListDeclaration && identifierCount(ts, source, childList) === 1) {
    removals.push(lineRemoval(text, contentStart + childListDeclaration.getStart(source), contentStart + childListDeclaration.end, false))
  }
  const result = mergeRemovals(removals).reduceRight((current, edit) => current.slice(0, edit.offset) + current.slice(edit.offset + edit.remove), text)
  return { ok: true, text: result, titles: blocks.map(block => attributeOf(block!, 'title') ?? '') }
}
