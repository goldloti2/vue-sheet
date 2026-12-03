// 頁籤頁：可以作為頁籤的現有頁面、由範本建立頁籤頁（現有的頁面或依欄位，列表可複製列表頁），以及刪除頁面時移除其頁籤
import type { NewPageResult, TabsPageRequest, TabsSource } from '../shared/pageFiles.ts'
import type { TabCandidate, TabRequest } from '../shared/tabPages.ts'
import type { SfcParser, TemplateNode, TextEdit } from './childListEdits.ts'
import type { CopiedList } from './tabConversion.ts'
import type { ProjectTools } from './templates.ts'
import type { TypeScript } from './vueBuild.ts'
import type TS from 'typescript'
import { directoryError, LIST_LAYOUTS, pageFileOf, pageFolderOf, pageNameError, viewError } from '../shared/pageFiles.ts'
import { literalText } from '../shared/schema.ts'
import { PAGES_DIR, schemaFileOf } from '../shared/tableFiles.ts'
import { columnTabsError, isTabCandidatePath, isTabListFor, tabComponentNames, tabImportPath, tabsError } from '../shared/tabPages.ts'
import {
  attributeText,
  countName,
  defaultSlotOf,
  DIRECTIVE,
  ELEMENT,
  elementsOf,
  identifierCount,
  lineRemoval,
  parentsOf,
} from './childListEdits.ts'
import { readProjectFile } from './files.ts'
import { readHasAction, tabListTemplateOf, tabListText } from './listPages.ts'
import { listProjectFiles } from './projectFiles.ts'
import { SchemaEditError } from './schema/schemaEdits.ts'
import { copiedListOf } from './tabConversion.ts'
import { readTableSummary } from './tableSummaries.ts'
import { fromTemplate, readTemplate, replaceOnce, routeText, routeTitleOf, writeOrFail } from './templates.ts'

const TAB_PAGE_MODULE = '@/components/ui/panel/TabPage.vue'

/** 讀取頁面所用的工具 */
export interface TabPageTools extends ProjectTools {
  sfc: SfcParser
}

function calleeName (ts: TypeScript, node: TS.CallExpression): string | null {
  return ts.isIdentifier(node.expression) ? node.expression.text : null
}

// defineProps 有必填的 prop：型別字面值中沒有 ? 的成員。執行期的宣告與型別的參照無法判斷，視為有
function propsRequired (ts: TypeScript, node: TS.CallExpression): boolean {
  if (node.arguments.length > 0) {
    return true
  }
  const type = node.typeArguments?.[0]
  if (type === undefined) {
    return false
  }
  return !ts.isTypeLiteralNode(type) || type.members.some(member => !ts.isPropertySignature(member) || member.questionToken === undefined)
}

// defineModel 有 required: true。選項不是物件字面值時無法判斷，視為有
function modelRequired (ts: TypeScript, node: TS.CallExpression): boolean {
  return node.arguments.some(argument => {
    if (ts.isStringLiteral(argument)) {
      return false
    }
    if (!ts.isObjectLiteralExpression(argument)) {
      return true
    }
    return argument.properties.some(property => !ts.isPropertyAssignment(property)
      || (ts.isIdentifier(property.name) && property.name.text === 'required' && property.initializer.kind !== ts.SyntaxKind.FalseKeyword))
  })
}

// 程式中的 prop：是否有必填的 prop 或 v-model、useListPage 列出的表，以及選填的 prop 的名稱
interface ScriptInfo {
  required: boolean
  tables: string[]
  props: string[]
}

function readScript (ts: TypeScript, code: string): ScriptInfo {
  const source = ts.createSourceFile('page.ts', code, ts.ScriptTarget.Latest, true)
  const info: ScriptInfo = { required: false, tables: [], props: [] }
  const visit = (node: TS.Node): void => {
    if (ts.isCallExpression(node)) {
      const name = calleeName(ts, node)
      info.required ||= (name === 'defineProps' && propsRequired(ts, node)) || (name === 'defineModel' && modelRequired(ts, node))
      const first = node.arguments[0]
      if (name === 'useListPage' && first) {
        info.tables.push(ts.isStringLiteral(first) ? first.text : '')
      }
      const type = node.typeArguments?.[0]
      if (name === 'defineProps' && type && ts.isTypeLiteralNode(type)) {
        info.props.push(...type.members.flatMap(member => ts.isPropertySignature(member) && member.questionToken && ts.isIdentifier(member.name) ? [member.name.text] : []))
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return info
}

/** 可以作為頁籤的頁面：模板中沒有 TabPage，且沒有必填的 prop 或 v-model。不可時為 null */
export function tabCandidateOf (sfc: SfcParser, ts: TypeScript, path: string, text: string): TabCandidate | null {
  const { descriptor } = sfc.parse(text)
  const ast = descriptor.template?.ast
  if (ast && elementsOf(ast, 'TabPage').length > 0) {
    return null
  }
  const scripts = [descriptor.script?.content, descriptor.scriptSetup?.content].flatMap(code => code === undefined ? [] : [readScript(ts, code)])
  if (scripts.some(script => script.required)) {
    return null
  }
  const file = path.slice(path.lastIndexOf('/') + 1, -'.vue'.length)
  const reference = path.slice(PAGES_DIR.length).split('/').includes('_ref')
  const tables = scripts.flatMap(script => script.tables)
  return {
    path,
    title: (reference ? null : routeTitleOf(text)) ?? file,
    table: tables.length === 1 && tables[0] !== '' ? tables[0]! : null,
    props: scripts.flatMap(script => script.props),
  }
}

/** 專案中可以作為頁籤的頁面，依路徑的順序 */
export async function readTabCandidates ({ sfc, ts, root }: TabPageTools): Promise<TabCandidate[]> {
  const paths = (await listProjectFiles(root)).filter(path => isTabCandidatePath(path)).toSorted()
  const found = await Promise.all(paths.map(async path => {
    const file = await readProjectFile(root, path)
    return file === null ? null : tabCandidateOf(sfc, ts, path, file.text)
  }))
  return found.filter(candidate => candidate !== null)
}

// 依欄位分頁籤的頁籤
type ColumnSource = Extract<TabsSource, { kind: 'column' }>

function failOn (error: string | null): void {
  if (error !== null) {
    throw new SchemaEditError(error)
  }
}

/** 由範本的頁籤頁產生的內容：標題、各頁面的匯入、頁籤與各頁籤的元素 */
export function tabsPageText (template: string, request: TabsPageRequest, tabs: readonly TabRequest[]): string {
  const names = tabComponentNames(tabs.map(tab => tab.page))
  let text = routeText(fromTemplate(template, request.directory), request.reference, request.title)
  text = replaceOnce(text, /(?:^ +import \w+ from '@\/pages\/[^']*'\n)+/m, () => tabs.map((tab, index) => `  import ${names[index]} from '${tabImportPath(tab.page)}'\n`).join(''))
  text = replaceOnce(text, /(<TabPage :tabs=")[^"]*"/, (_all, before) => `${before}${attributeText(literalText(tabs.map(tab => tab.name)))}"`)
  return replaceOnce(text, /(?:^( +)<\w+ v-if="[^"]*" \/>\n)+/m, (_all, indent) => tabs
    .map((tab, index) => `${indent}<${names[index]} v-if="${attributeText(`tab === ${literalText(tab.name)}`)}" />\n`)
    .join(''))
}

/**
 * 由範本的依欄位分頁籤的頁籤頁產生的內容：標題、列表的匯入、頁籤與傳入列表的值。
 * 全部的選項以 optionsOf 讀取，自訂的選項與 boolean 的名稱直接寫出陣列。boolean 以是的名稱比較
 */
export function columnTabsPageText (template: string, request: TabsPageRequest, source: ColumnSource, boolean: boolean, list: string): string {
  const { column, tabs } = source
  const [name] = tabComponentNames([list])
  let text = routeText(fromTemplate(template, source.table), request.reference, request.title)
  // 列表的匯入接在 TabPage 之後，與匯入的排序相同
  text = replaceOnce(text, /^ +import \w+ from '\.\/_ref\/[^']*'\n/m, () => '')
  text = replaceOnce(text, /^( +)(import TabPage from .*\n)/m, (_all, indent, line) => `${indent}${line}${indent}import ${name} from '${tabImportPath(list)}'\n`)
  const value = boolean ? `tab === ${literalText(tabs![0]!)}` : 'tab'
  // 模板中的 prop 寫成 kebab-case
  const attribute = column.replaceAll(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)
  text = replaceOnce(text, /<\w+ :status="tab" \/>/, () => `<${name} :${attribute}="${attributeText(value)}" />`)
  if (tabs === null) {
    text = replaceOnce(text, /(optionsOf\('\w+', )'status'\)/, (_all, before) => `${before}${literalText(column)})`)
    return text.replaceAll('statusTabs', `${column}Tabs`)
  }
  text = replaceOnce(text, /^ +import \{ optionsOf \} from .*\n/m, () => '')
  text = replaceOnce(text, /\n\n(?: +\/\/.*\n)* +const statusTabs = .*$/m, () => '')
  return replaceOnce(text, /:tabs="statusTabs"/, () => `:tabs="${attributeText(literalText(tabs))}"`)
}

// 依欄位分頁籤：先寫入新的列表，再寫入頁籤頁，最後寫入匯入原頁的檔案。現有的列表須仍可作為此欄位的頁籤用列表。複製原頁的列表可取代原頁
async function createColumnTabsPage (tools: TabPageTools, request: TabsPageRequest, input: ColumnSource, file: string, paths: readonly string[]): Promise<NewPageResult> {
  const { ts, root } = tools
  const schema = await readProjectFile(root, schemaFileOf(input.table))
  const summary = schema === null ? null : readTableSummary(ts, schema.text)
  const column = summary?.columns.find(item => item.key === input.column)
  const source: ColumnSource = { ...input, tabs: column?.type === 'boolean' ? (input.tabs?.map(tab => tab.trim()) ?? null) : input.tabs }
  const newList = typeof source.list !== 'string' && !('from' in source.list)
  failOn(summary === null ? `找不到表 ${input.table}。` : columnTabsError(column, source.tabs, newList))

  let list: { file: string, text: string } | null = null
  let copied: CopiedList | null = null
  if (typeof source.list === 'string') {
    const path = source.list
    const candidates = await readTabCandidates(tools)
    failOn(candidates.some(candidate => candidate.path === path && isTabListFor(candidate, source.table, source.column))
      ? null
      : `${path} 不是列出 ${source.table}、有 ${source.column} 這個 prop 的引用畫面。`)
  } else if ('from' in source.list) {
    copied = await copiedListOf(tools, source.table, column!, source.list, file, paths)
    list = copied
  } else {
    const { directory, name, layout, view } = source.list
    const listFile = pageFileOf(directory, name, 'reference')
    failOn(directoryError(directory, paths)
      ?? pageNameError(directory, name, 'reference', paths)
      ?? (LIST_LAYOUTS.includes(layout) ? viewError(layout, view, summary!) : `沒有版面 ${layout}。`)
      ?? (listFile === file ? '列表與頁籤頁的檔案相同。' : null))
    const [template, has] = await Promise.all([readTemplate(root, tabListTemplateOf(layout)), readHasAction(tools, source.table)])
    list = { file: listFile, text: tabListText(template, source.table, column!, source.list, has) }
  }

  const text = columnTabsPageText(await readTemplate(root, 'pages/tab-list.vue'), request, source, column!.type === 'boolean', list?.file ?? source.list as string)
  const pageHash = copied?.pageHash ?? null
  if (list !== null) {
    await writeOrFail(tools, list.file, list.text, null)
  }
  await writeOrFail(tools, file, text, pageHash)
  for (const importer of copied?.importers ?? []) {
    await writeOrFail(tools, importer.file, importer.text, importer.hash)
  }
  if (pageHash !== null) {
    return { created: [list!.file], edited: [file, ...copied!.importers.map(importer => importer.file)], notice: null }
  }
  return { created: [file, ...list === null ? [] : [list.file]], edited: [], notice: null }
}

// 複製原頁的列表的原頁。其他來源為 null
function originPathOf (source: TabsSource): string | null {
  return source.kind === 'column' && typeof source.list !== 'string' && 'from' in source.list ? source.list.from : null
}

/** 建立頁籤頁。所選的頁面須仍可作為頁籤。頁籤頁的檔案可為複製其列表的原頁，此時取代原頁 */
export async function createTabsPage (tools: TabPageTools, input: TabsPageRequest): Promise<NewPageResult> {
  const request: TabsPageRequest = { ...input, title: input.reference ? '' : input.title.trim() }
  const paths = await listProjectFiles(tools.root)
  const folder = pageFolderOf(request)
  const file = pageFileOf(request.directory, request.name, folder)
  const taken = originPathOf(request.source) === file ? paths.filter(path => path !== file) : paths
  failOn(directoryError(request.directory, paths)
    ?? pageNameError(request.directory, request.name, folder, taken)
    ?? (!request.reference && request.title === '' ? '請輸入標題。' : null))
  if (request.source.kind === 'column') {
    return createColumnTabsPage(tools, request, request.source, file, paths)
  }
  const tabs = request.source.tabs.map(tab => ({ ...tab, name: tab.name.trim() }))
  const candidates = await readTabCandidates(tools)
  failOn(tabsError(tabs, candidates.map(candidate => candidate.path)))
  const text = tabsPageText(await readTemplate(tools.root, 'pages/tab-pages.vue'), request, tabs)
  await writeOrFail(tools, file, text, null)
  return { created: [file], edited: [], notice: null }
}

/** 移除後的文字與頁籤的名稱，或不能移除 */
export type TabRemoval = { ok: true, text: string, titles: string[] } | { ok: false }

// 只有預設匯入 module 的 import 宣告
function defaultImportOf (ts: TypeScript, source: TS.SourceFile, module: string): TS.ImportDeclaration[] {
  return source.statements.filter((statement): statement is TS.ImportDeclaration => ts.isImportDeclaration(statement)
    && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === module
    && statement.importClause?.name !== undefined && statement.importClause.namedBindings === undefined)
}

function directiveOf (node: TemplateNode, name: string) {
  return node.props?.find(prop => prop.type === DIRECTIVE && prop.name === name)
}

// TabPage 的 :tabs 中的字串。不是只有字串的陣列時為 null
function tabNames (ts: TypeScript, expression: string): string[] | null {
  const source = ts.createSourceFile('tabs.ts', `(${expression})`, ts.ScriptTarget.Latest, true)
  const statement = source.statements[0]
  const value = statement && ts.isExpressionStatement(statement) && ts.isParenthesizedExpression(statement.expression) ? statement.expression.expression : null
  if (!value || !ts.isArrayLiteralExpression(value) || !value.elements.every(element => ts.isStringLiteral(element))) {
    return null
  }
  return value.elements.map(element => (element as TS.StringLiteral).text)
}

// 元件於 TabPage 的 default slot 中唯一的元素，與其頁籤的名稱。:tabs 須為字串的陣列且有此名稱，下一個元素不可有 v-else 或 v-else-if
function tabUsageOf (ts: TypeScript, ast: TemplateNode, component: string, tabPage: string) {
  const usages = elementsOf(ast, component)
  const parents = parentsOf(ast, null, new Map())
  const usage = usages.length === 1 ? usages[0]! : null
  const slot = usage ? parents.get(usage) ?? null : null
  const owner = slot ? parents.get(slot) ?? null : null
  if (!usage || !slot || owner?.type !== ELEMENT || owner.tag !== tabPage || defaultSlotOf(owner) !== slot) {
    return null
  }
  const name = /^\s*[\w$]+\s*===\s*'([^'\\]*)'\s*$/.exec(directiveOf(usage, 'if')?.exp?.content ?? '')?.[1]
  const siblings = (slot.children ?? []).filter(child => child.type === ELEMENT)
  const next = siblings[siblings.indexOf(usage) + 1]
  const tabsExp = owner.props?.find(prop => prop.type === DIRECTIVE && prop.name === 'bind' && prop.arg?.content === 'tabs')?.exp
  const names = tabsExp ? tabNames(ts, tabsExp.content) : null
  if (name === undefined || (next && (directiveOf(next, 'else') || directiveOf(next, 'else-if'))) || !tabsExp || !names?.includes(name)) {
    return null
  }
  return { usage, name, tabsExp, names }
}

/**
 * 移除以 specifier 匯入的元件所在的頁籤：TabPage 的 default slot 中，以 v-if="tab === '名稱'" 顯示的元素。
 * 元素、:tabs 中的名稱與匯入一併移除。下一個元素有 v-else 或 v-else-if，或元件有其他用法時不移除
 */
export function removeTab (sfc: SfcParser, ts: TypeScript, text: string, specifier: string): TabRemoval {
  const { descriptor } = sfc.parse(text)
  const script = descriptor.scriptSetup
  const ast = descriptor.template?.ast
  if (!script || !ast || descriptor.script) {
    return { ok: false }
  }
  const source = ts.createSourceFile('page.ts', script.content, ts.ScriptTarget.Latest, true)
  const imports = defaultImportOf(ts, source, specifier)
  const component = imports[0]?.importClause?.name?.text
  const tabPage = defaultImportOf(ts, source, TAB_PAGE_MODULE)[0]?.importClause?.name?.text
  const found = imports.length === 1 && component !== undefined && tabPage !== undefined ? tabUsageOf(ts, ast, component, tabPage) : null
  if (!found || countName(descriptor.template!.content, component!) !== (found.usage.isSelfClosing ? 1 : 2) || identifierCount(ts, source, component!) !== 1) {
    return { ok: false }
  }

  const { usage, name, tabsExp, names } = found
  const contentStart = script.loc.start.offset
  const declaration = imports[0]!
  const edits: TextEdit[] = [
    lineRemoval(text, usage.loc.start.offset, usage.loc.end.offset, false),
    { offset: tabsExp.loc.start.offset, remove: tabsExp.loc.end.offset - tabsExp.loc.start.offset, insert: attributeText(literalText(names.filter(item => item !== name))) },
    lineRemoval(text, contentStart + declaration.getStart(source), contentStart + declaration.end, false),
  ]
  const result = edits.toSorted((a, b) => b.offset - a.offset)
    .reduce((current, edit) => current.slice(0, edit.offset) + edit.insert + current.slice(edit.offset + edit.remove), text)
  return { ok: true, text: result, titles: [name] }
}
