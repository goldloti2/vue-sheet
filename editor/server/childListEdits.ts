import type { TypeScript } from './vueBuild.ts'
// 在詳細頁的 DetailPage 中加入子表區塊（ChildList 與其中的展開頁），以及兩者的匯入
import type TS from 'typescript'
import { pascalCase } from './templates.ts'
import { importFromVueBuild } from './vueBuild.ts'

const CHILD_LIST_MODULE = '@/components/ui/page/ChildList.vue'

// @vue/compiler-dom 的節點種類
const ELEMENT = 1
const DIRECTIVE = 7
// 元素的 tagType：<template>
const TEMPLATE_TAG = 3

/** @vue/compiler-sfc，只列出此處用到的部分。位置皆為整個檔案中的位置 */
interface SourceLocation {
  start: { offset: number }
  end: { offset: number }
  source: string
}

interface TemplateProp {
  type: number
  name: string
  arg?: { content: string }
  exp?: { content: string }
}

interface TemplateNode {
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
      template: { ast?: TemplateNode } | null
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
}

/** 加入後的文字，或無法加入的原因 */
export type ChildListEdit = { ok: true, text: string } | { ok: false, reason: string }

interface TextEdit {
  offset: number
  remove: number
  insert: string
}

function elementsOf (node: TemplateNode, tag: string): TemplateNode[] {
  const own = node.type === ELEMENT && node.tag === tag ? [node] : []
  return [...own, ...(node.children ?? []).flatMap(child => elementsOf(child, tag))]
}

function bindingOf (node: TemplateNode, name: string): string | null {
  const prop = node.props?.find(item => item.type === DIRECTIVE && item.name === 'bind' && item.arg?.content === name)
  return prop?.exp?.content ?? null
}

// <template #default>、<template v-slot:default> 或 <template v-slot>
function defaultSlotOf (node: TemplateNode): TemplateNode | null {
  return node.children?.find(child => child.type === ELEMENT && child.tagType === TEMPLATE_TAG
    && child.props?.some(prop => prop.type === DIRECTIVE && prop.name === 'slot' && (prop.arg === undefined || prop.arg.content === 'default'))) ?? null
}

// 位置所在的那一行的縮排
function indentAt (text: string, offset: number): string {
  const start = text.lastIndexOf('\n', offset - 1) + 1
  return /^[ \t]*/.exec(text.slice(start))![0]
}

function attributeText (value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
}

function blockText (block: ChildListBlock, component: string, childList: string, id: string, indent: string): string {
  return [
    `${indent}<${childList} title="${attributeText(block.title)}" :to="\`/${block.table}/\${${id}}/${block.name}\`">`,
    `${indent}  <${component} />`,
    `${indent}</${childList}>`,
  ].join('\n')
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

/** 在詳細頁唯一的 DetailPage 的 default slot 最後加入子表區塊，並匯入 ChildList 與展開頁 */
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

  const slot = defaultSlotOf(page)
  const container = slot ?? page
  const indent = `${indentAt(text, container.loc.start.offset)}  `
  const blockLines = blockText(block, component, childList, id, indent)
  const edits = [
    page.isSelfClosing ? selfClosingEdit(text, page, blockLines) : templateEdit(text, container, blockLines),
    importEdit(ts, source, script.loc.start.offset, imports),
  ].toSorted((a, b) => b.offset - a.offset)
  const result = edits.reduce((current, edit) => current.slice(0, edit.offset) + edit.insert + current.slice(edit.offset + edit.remove), text)
  return { ok: true, text: result }
}
