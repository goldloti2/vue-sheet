// 為列表頁加入頁籤頁：讀取原頁、由原頁產生頁籤用列表，以及取代原頁時修改匯入原頁的檔案
import type { FileContent } from '../shared/api.ts'
import type { CopiedListRequest, ListLayout, TabOrigin } from '../shared/pageFiles.ts'
import type { TemplateNode } from './childListEdits.ts'
import type { Importer, ImportTools } from './imports.ts'
import type { TypeScript } from './vueBuild.ts'
import type TS from 'typescript'
import { directoryError, isTabOriginPath, LIST_LAYOUTS, pageFileOf, pageNameError } from '../shared/pageFiles.ts'
import { PAGES_DIR, schemaFileOf } from '../shared/tableFiles.ts'
import { originNameError } from '../shared/tabPages.ts'
import { ATTRIBUTE, elementsOf } from './childListEdits.ts'
import { readProjectFile } from './files.ts'
import { aliasOf, moduleSpecifiers, readImporters, resolveImport, retargetImports, scriptsOf } from './imports.ts'
import { listProjectFiles } from './projectFiles.ts'
import { SchemaEditError } from './schema/schemaEdits.ts'
import { routeTitleOf } from './templates.ts'

// 原頁的 <script setup> 中，加入 prop 與 match 時用到的節點
interface OriginScript {
  source: TS.SourceFile
  /** <script setup> 的內容在檔案中的位置 */
  offset: number
  /** useListPage 的第一個參數 */
  table: TS.StringLiteral
  /** useListPage 的第二個參數。沒有時為 null */
  options: TS.ObjectLiteralExpression | null
  /** match 回傳的物件。沒有 match 時為 null */
  match: TS.ObjectLiteralExpression | null
  /** defineProps 的解構與型別。沒有 defineProps 時為 null */
  props: { pattern: TS.ObjectBindingPattern, type: TS.TypeLiteralNode } | null
}

type OriginParse = { ok: true, script: OriginScript, names: string[], layout: ListLayout | null } | { ok: false, reason: string }

function callsOf (ts: TypeScript, source: TS.SourceFile, name: string): TS.CallExpression[] {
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

function propertyNameOf (ts: TypeScript, name: TS.PropertyName | undefined): string | null {
  return name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : null
}

function bindingNames (ts: TypeScript, name: TS.BindingName): string[] {
  if (ts.isIdentifier(name)) {
    return [name.text]
  }
  return name.elements.flatMap(element => ts.isBindingElement(element) ? bindingNames(ts, element.name) : [])
}

// 最上層宣告的名稱：匯入、變數、函式、類別與 enum
function topLevelNames (ts: TypeScript, source: TS.SourceFile): string[] {
  return source.statements.flatMap(statement => {
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause
      const bindings = clause?.namedBindings
      return [
        ...clause?.name ? [clause.name.text] : [],
        ...bindings && ts.isNamespaceImport(bindings) ? [bindings.name.text] : [],
        ...bindings && ts.isNamedImports(bindings) ? bindings.elements.map(element => element.name.text) : [],
      ]
    }
    if (ts.isVariableStatement(statement)) {
      return statement.declarationList.declarations.flatMap(declaration => bindingNames(ts, declaration.name))
    }
    if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) && statement.name) {
      return [statement.name.text]
    }
    return []
  })
}

// ListPage 的 item。不是列表的版面時為 null
function layoutOf (ast: TemplateNode | undefined): ListLayout | null {
  const pages = ast ? elementsOf(ast, 'ListPage') : []
  const item = pages.length === 1 ? pages[0]!.props?.find(prop => prop.type === ATTRIBUTE && prop.name === 'item')?.value?.content : undefined
  return LIST_LAYOUTS.find(layout => layout === item) ?? null
}

// 原頁的一部分與其中已有的名稱，或讀不懂的原因
type Part<T> = { value: T, keys: string[] } | { reason: string }

// useListPage 的 match 回傳的物件與其中的 key。沒有 match 時為 null
function matchOf (ts: TypeScript, options: TS.ObjectLiteralExpression | undefined): Part<TS.ObjectLiteralExpression | null> {
  const property = options?.properties.find(item => propertyNameOf(ts, item.name) === 'match')
  if (!property) {
    return { value: null, keys: [] }
  }
  const value = ts.isPropertyAssignment(property) ? property.initializer : null
  if (!value || !ts.isArrowFunction(value) || value.parameters.length > 0 || !ts.isParenthesizedExpression(value.body) || !ts.isObjectLiteralExpression(value.body.expression)) {
    return { reason: 'useListPage 的 match 須寫成 () => ({ … })。' }
  }
  const match = value.body.expression
  const keys = match.properties.filter(item => !ts.isSpreadAssignment(item))
    .map(item => ts.isPropertyAssignment(item) || ts.isShorthandPropertyAssignment(item) ? propertyNameOf(ts, item.name) : null)
  return keys.includes(null) ? { reason: 'match 的物件中不能有計算的 key 或方法。' } : { value: match, keys: keys as string[] }
}

// defineProps 的解構、型別與 prop 的名稱。沒有 defineProps 時為 null
function propsOf (ts: TypeScript, source: TS.SourceFile, sources: readonly TS.SourceFile[]): Part<OriginScript['props']> {
  const defines = sources.flatMap(item => callsOf(ts, item, 'defineProps'))
  if (defines.length === 0) {
    return { value: null, keys: [] }
  }
  const define = defines.length === 1 ? callsOf(ts, source, 'defineProps')[0] : undefined
  const declaration = define?.parent
  const type = define?.typeArguments?.[0]
  if (!define || !declaration || !ts.isVariableDeclaration(declaration) || declaration.initializer !== define || !ts.isObjectBindingPattern(declaration.name)
    || define.arguments.length > 0 || !type || !ts.isTypeLiteralNode(type) || declaration.name.elements.some(element => element.dotDotDotToken)) {
    return { reason: 'defineProps 須寫成 const { … } = defineProps<{ … }>()。' }
  }
  const keys = type.members.map(member => ts.isPropertySignature(member) ? propertyNameOf(ts, member.name) : null)
  return keys.includes(null) ? { reason: 'defineProps 的型別只能有屬性。' } : { value: { pattern: declaration.name, type }, keys: keys as string[] }
}

/** 讀懂原頁：只有一個 useListPage('表', { match: () => ({ … }) })，以及以解構取值的 defineProps。讀不懂時回傳原因 */
export function parseOrigin (sfc: ImportTools['sfc'], ts: TypeScript, text: string): OriginParse {
  const { descriptor } = sfc.parse(text)
  const setup = descriptor.scriptSetup
  if (!setup) {
    return { ok: false, reason: '沒有 <script setup>。' }
  }
  const source = ts.createSourceFile('page.ts', setup.content, ts.ScriptTarget.Latest, true)
  const sources = [source, ...descriptor.script ? [ts.createSourceFile('script.ts', descriptor.script.content, ts.ScriptTarget.Latest, true)] : []]

  const lists = sources.flatMap(item => callsOf(ts, item, 'useListPage'))
  const call = lists.length === 1 ? callsOf(ts, source, 'useListPage')[0] : undefined
  if (!call) {
    return { ok: false, reason: '須只有一個 useListPage。' }
  }
  const [table, options] = call.arguments
  if (!table || !ts.isStringLiteral(table) || call.arguments.length > 2) {
    return { ok: false, reason: 'useListPage 的第一個參數須為表的代號。' }
  }
  if (options && !ts.isObjectLiteralExpression(options)) {
    return { ok: false, reason: 'useListPage 的第二個參數須為物件。' }
  }
  const match = matchOf(ts, options)
  const props = propsOf(ts, source, sources)
  if ('reason' in match || 'reason' in props) {
    return { ok: false, reason: 'reason' in match ? match.reason : (props as { reason: string }).reason }
  }
  const names = [...sources.flatMap(item => topLevelNames(ts, item)), ...match.keys, ...props.keys]
  const script: OriginScript = { source, offset: setup.loc.start.offset, table, options: options ?? null, match: match.value, props: props.value }
  return { ok: true, script, names: [...new Set(names)], layout: layoutOf(descriptor.template?.ast) }
}

interface LoadedOrigin {
  origin: TabOrigin
  file: FileContent
  script: OriginScript
  importers: Importer[]
}

// 讀取原頁。不能加入頁籤頁時拋出錯誤
async function loadOrigin (tools: ImportTools, path: string): Promise<LoadedOrigin> {
  const { sfc, ts, root } = tools
  if (!isTabOriginPath(path)) {
    throw new SchemaEditError(`不能為 ${path} 加入頁籤頁。`)
  }
  const file = await readProjectFile(root, path)
  if (file === null) {
    throw new SchemaEditError(`找不到 ${path}。`)
  }
  const parsed = parseOrigin(sfc, ts, file.text)
  if (!parsed.ok) {
    throw new SchemaEditError(`不能為 ${path} 加入頁籤頁：${parsed.reason}`)
  }
  const paths = await listProjectFiles(root)
  const table = parsed.script.table.text
  if (!paths.includes(schemaFileOf(table))) {
    throw new SchemaEditError(`不能為 ${path} 加入頁籤頁：找不到表 ${table}。`)
  }
  const importers = await readImporters(tools, path, paths)
  const [directory, name] = path.slice(PAGES_DIR.length, -'.vue'.length).split('/') as [string, string]
  return {
    origin: { path, table, directory, name, title: routeTitleOf(file.text) ?? '', layout: parsed.layout, names: parsed.names, importers: importers.map(item => item.file) },
    file,
    script: parsed.script,
    importers,
  }
}

/** 讀取可以加入頁籤頁的列表頁。不能加入時拋出錯誤與原因 */
export async function readTabOrigin (tools: ImportTools, path: string): Promise<TabOrigin> {
  return (await loadOrigin(tools, path)).origin
}

interface Edit {
  start: number
  end: number
  insert: string
}

// pos 所在的行的縮排
function indentAt (text: string, pos: number): string {
  return /^[ \t]*/.exec(text.slice(text.lastIndexOf('\n', pos - 1) + 1))![0]
}

// 空的 { } 中寫入唯一的一項
function onlyItemEdit (start: number, end: number, item: string): Edit {
  return { start: start + 1, end: end - 1, insert: ` ${item} ` }
}

// 在物件的 { 之後加上第一項。{ 之後換行時另起一行，縮排與原本的第一行相同
function firstItemEdit (text: string, node: TS.ObjectLiteralExpression, source: TS.SourceFile, item: string): Edit {
  const open = node.getStart(source)
  if (node.properties.length === 0) {
    return onlyItemEdit(open, node.end, item)
  }
  const first = open + 1 + text.slice(open + 1).search(/\S/)
  const multiline = text.slice(open, first).includes('\n')
  return { start: open + 1, end: open + 1, insert: multiline ? `\n${indentAt(text, first)}${item},` : ` ${item},` }
}

// 加上欄位的選填 prop：沒有 defineProps 時加在最後一個匯入之後，已有時加在解構與型別的最後
function propEdits (ts: TypeScript, script: OriginScript, key: string, boolean: boolean): Edit[] {
  const { source, props } = script
  const text = source.text
  const type = `${key}?: ${boolean ? 'boolean' : 'string'}`
  const binding = boolean ? `${key} = undefined` : key
  if (props === null) {
    const statements = source.statements
    const indent = indentAt(text, statements[0]!.getStart(source))
    const declaration = `// ${key}：由頁籤頁傳入，只列出此值的列。沒有傳入時列出全部\n${indent}const { ${binding} } = defineProps<{\n${indent}  ${type}\n${indent}}>()`
    const last = statements.findLast(statement => ts.isImportDeclaration(statement))
    return last
      ? [{ start: last.end, end: last.end, insert: `\n\n${indent}${declaration}` }]
      : [{ start: statements[0]!.getStart(source), end: statements[0]!.getStart(source), insert: `${declaration}\n\n${indent}` }]
  }
  const { pattern, type: literal } = props
  const element = pattern.elements.at(-1)
  const bindingEdit: Edit = element
    ? { start: element.end, end: element.end, insert: `, ${binding}` }
    : onlyItemEdit(pattern.getStart(source), pattern.end, binding)
  const member = literal.members.at(-1)
  let typeEdit: Edit
  if (!member) {
    typeEdit = onlyItemEdit(literal.getStart(source), literal.end, type)
  } else if (literal.getText(source).includes('\n')) {
    typeEdit = { start: member.end, end: member.end, insert: `\n${indentAt(text, member.getStart(source))}${type}` }
  } else {
    typeEdit = { start: member.end, end: member.end, insert: `${/[,;]$/.test(member.getText(source)) ? ' ' : ', '}${type}` }
  }
  return [bindingEdit, typeEdit]
}

// 欄位併入 useListPage 的 match，置於物件的第一項
function matchEdit (script: OriginScript, key: string): Edit {
  const { source, table, options, match } = script
  const text = source.text
  if (options === null) {
    return { start: table.end, end: table.end, insert: `, { match: () => ({ ${key} }) }` }
  }
  const target = match ?? options
  return firstItemEdit(text, target, source, match === null ? `match: () => ({ ${key} })` : key)
}

/**
 * 由原頁產生頁籤用列表的內容：刪除 <route>，相對路徑的匯入改為 @/，加上欄位的選填 prop，並併入 useListPage 的 match。
 * boolean 欄位沒有傳入時為 undefined，不篩選
 */
export function copiedListText (sfc: ImportTools['sfc'], ts: TypeScript, path: string, text: string, column: { key: string, type: string | null }): string {
  const parsed = parseOrigin(sfc, ts, text)
  if (!parsed.ok) {
    throw new SchemaEditError(`不能為 ${path} 加入頁籤頁：${parsed.reason}`)
  }
  const { script } = parsed
  const edits: Edit[] = []
  const route = /^<route[^>]*>[\s\S]*?<\/route>\n+/m.exec(text)
  if (route) {
    edits.push({ start: route.index, end: route.index + route[0].length, insert: '' })
  }
  for (const block of scriptsOf(sfc, path, text)) {
    const source = ts.createSourceFile('file.ts', block.content, ts.ScriptTarget.Latest, true)
    for (const literal of moduleSpecifiers(ts, source)) {
      const target = literal.text.startsWith('.') ? resolveImport(path, literal.text) : null
      if (target !== null) {
        edits.push({ start: block.offset + literal.getStart(source), end: block.offset + literal.end, insert: `'${aliasOf(target)}'` })
      }
    }
  }
  const scriptEdits = [...propEdits(ts, script, column.key, column.type === 'boolean'), matchEdit(script, column.key)]
  edits.push(...scriptEdits.map(edit => ({ ...edit, start: edit.start + script.offset, end: edit.end + script.offset })))
  return edits.toSorted((a, b) => b.start - a.start)
    .reduce((current, edit) => current.slice(0, edit.start) + edit.insert + current.slice(edit.end), text)
}

/** 複製原頁而成的列表，以及取代原頁時的原頁內容的 hash 與修改後的匯入原頁的檔案 */
export interface CopiedList {
  file: string
  text: string
  /** 頁籤頁取代原頁時為原頁的 hash，否則為 null */
  pageHash: string | null
  importers: { file: string, text: string, hash: string }[]
}

function failOn (error: string | null): void {
  if (error !== null) {
    throw new SchemaEditError(error)
  }
}

/** 由原頁產生頁籤用列表。page 為頁籤頁的檔案，與原頁相同時取代原頁，匯入原頁的檔案改為匯入列表 */
export async function copiedListOf (tools: ImportTools, table: string, column: { key: string, type: string | null }, list: CopiedListRequest, page: string, paths: readonly string[]): Promise<CopiedList> {
  const { sfc, ts } = tools
  const { origin, file, importers } = await loadOrigin(tools, list.from)
  failOn(origin.table === table ? originNameError(column.key, origin.names) : `${list.from} 列出的表不是 ${table}。`)
  failOn(directoryError(list.directory, paths) ?? pageNameError(list.directory, list.name, 'reference', paths))
  const listFile = pageFileOf(list.directory, list.name, 'reference')
  const replacing = page === list.from
  return {
    file: listFile,
    text: copiedListText(sfc, ts, list.from, file.text, column),
    pageHash: replacing ? file.hash : null,
    importers: replacing ? importers.map(item => ({ file: item.file, text: retargetImports(tools, item.file, item.text, list.from, listFile), hash: item.hash })) : [],
  }
}
