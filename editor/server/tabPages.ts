// 頁籤頁：可以作為頁籤的現有頁面、由範本建立頁籤頁，以及刪除頁面時移除其頁籤
import type { NewPageResult, TabsPageRequest } from '../shared/pageFiles.ts'
import type { TabCandidate } from '../shared/tabPages.ts'
import type { SfcParser, TemplateNode, TextEdit } from './childListEdits.ts'
import type { ProjectTools } from './templates.ts'
import type { TypeScript } from './vueBuild.ts'
import type TS from 'typescript'
import { directoryError, pageFileOf, pageFolderOf, pageNameError } from '../shared/pageFiles.ts'
import { literalText } from '../shared/schema.ts'
import { PAGES_DIR } from '../shared/tableFiles.ts'
import { isTabCandidatePath, tabComponentNames, tabImportPath, tabsError } from '../shared/tabPages.ts'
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
import { listProjectFiles } from './projectFiles.ts'
import { SchemaEditError } from './schema/schemaEdits.ts'
import { fromTemplate, readTemplate, replaceOnce, routeText, writeOrFail } from './templates.ts'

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

// 程式中有必填的 prop 或 v-model
function requiresInput (ts: TypeScript, code: string): boolean {
  const source = ts.createSourceFile('page.ts', code, ts.ScriptTarget.Latest, true)
  let required = false
  const visit = (node: TS.Node): void => {
    if (ts.isCallExpression(node)) {
      const name = calleeName(ts, node)
      required ||= (name === 'defineProps' && propsRequired(ts, node)) || (name === 'defineModel' && modelRequired(ts, node))
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return required
}

// <route> 中的 title
function routeTitleOf (text: string): string | null {
  const route = /<route[^>]*>([\s\S]*?)<\/route>/.exec(text)?.[1]
  return route === undefined ? null : /\btitle:\s*(['"])(.*?)\1/.exec(route)?.[2] ?? null
}

/** 可以作為頁籤的頁面：模板中沒有 TabPage，且沒有必填的 prop 或 v-model。不可時為 null */
export function tabCandidateOf (sfc: SfcParser, ts: TypeScript, path: string, text: string): TabCandidate | null {
  const { descriptor } = sfc.parse(text)
  const ast = descriptor.template?.ast
  if (ast && elementsOf(ast, 'TabPage').length > 0) {
    return null
  }
  if ([descriptor.script?.content, descriptor.scriptSetup?.content].some(code => code !== undefined && requiresInput(ts, code))) {
    return null
  }
  const file = path.slice(path.lastIndexOf('/') + 1, -'.vue'.length)
  const reference = path.slice(PAGES_DIR.length).split('/').includes('_ref')
  return { path, title: (reference ? null : routeTitleOf(text)) ?? file }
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

/** 由範本的頁籤頁產生的內容：標題、各頁面的匯入、頁籤與各頁籤的元素 */
export function tabsPageText (template: string, request: TabsPageRequest): string {
  const { tabs } = request
  const names = tabComponentNames(tabs.map(tab => tab.page))
  let text = routeText(fromTemplate(template, request.directory), request.reference, request.title)
  text = replaceOnce(text, /(?:^ +import \w+ from '@\/pages\/[^']*'\n)+/m, () => tabs.map((tab, index) => `  import ${names[index]} from '${tabImportPath(tab.page)}'\n`).join(''))
  text = replaceOnce(text, /(<TabPage :tabs=")[^"]*"/, (_all, before) => `${before}${attributeText(literalText(tabs.map(tab => tab.name)))}"`)
  return replaceOnce(text, /(?:^( +)<\w+ v-if="[^"]*" \/>\n)+/m, (_all, indent) => tabs
    .map((tab, index) => `${indent}<${names[index]} v-if="${attributeText(`tab === ${literalText(tab.name)}`)}" />\n`)
    .join(''))
}

/** 建立頁籤頁。所選的頁面須仍可作為頁籤 */
export async function createTabsPage (tools: TabPageTools, input: TabsPageRequest): Promise<NewPageResult> {
  const request: TabsPageRequest = { ...input, title: input.reference ? '' : input.title.trim(), tabs: input.tabs.map(tab => ({ ...tab, name: tab.name.trim() })) }
  const paths = await listProjectFiles(tools.root)
  const folder = pageFolderOf(request)
  const candidates = await readTabCandidates(tools)
  const error = directoryError(request.directory, paths)
    ?? pageNameError(request.directory, request.name, folder, paths)
    ?? (!request.reference && request.title === '' ? '請輸入標題。' : null)
    ?? tabsError(request.tabs, candidates.map(candidate => candidate.path))
  if (error !== null) {
    throw new SchemaEditError(error)
  }
  const text = tabsPageText(await readTemplate(tools.root, 'pages/tab-pages.vue'), request)
  const file = pageFileOf(request.directory, request.name, folder)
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
