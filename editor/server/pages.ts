// 由範本新增頁面，立即寫入
import type { TableSummary } from '../shared/api.ts'
import type { ChartPageRequest, ChildBlockRequest, ChildPageRequest, DetailPageRequest, ListLayout, ListPageRequest, NewPageRequest, NewPageResult, ViewLayout, ViewSelection } from '../shared/pageFiles.ts'
import type { SfcParser } from './childListEdits.ts'
import type { ProjectTools } from './templates.ts'
import type { TypeScript } from './vueBuild.ts'
import { chartError } from '../shared/chartPages.ts'
import { childPageNameError, detailPageFileOf, LIST_LAYOUTS, pageFileOf, pageFolderOf, pageNameError, VIEW_LAYOUTS, viewError } from '../shared/pageFiles.ts'
import { literalText, propertyKeyText } from '../shared/schema.ts'
import { schemaFileOf } from '../shared/tableFiles.ts'
import { ACTIONS_REGISTRY_FILE, actionsFileOf, actionsNameOf } from '../shared/tableKeys.ts'
import { chartObjectText } from './chartPages.ts'
import { addChildList } from './childListEdits.ts'
import { readProjectFile, writeProjectFile } from './files.ts'
import { listProjectFiles } from './projectFiles.ts'
import { ACTIONS_REGISTRY, parseRegistry } from './schema/registry.ts'
import { addRowMember } from './schema/schemaColumns.ts'
import { ensureNamedImport, SchemaEditError } from './schema/schemaEdits.ts'
import { findSchemaNodes, parseSource } from './schema/schemaModel.ts'
import { readActionNames } from './tableActions.ts'
import { readTableSummary } from './tableSummaries.ts'
import { fromTemplate, readRequired, readTemplate, replaceOnce, writeOrFail } from './templates.ts'

// 一條子表的關聯：父表、子表與子表指向父表的 ref 欄位
type ChildRelationSpec = Pick<ChildPageRequest, 'table' | 'child' | 'ref'>
// 一份展開頁的內容
type ChildPageSpec = Pick<ChildPageRequest, 'table' | 'child' | 'ref' | 'name' | 'title' | 'layout' | 'view'>

// 範本的列表頁與詳細頁用到的動作
type TemplateAction = 'new' | 'bulkDelete' | 'edit' | 'delete'
type HasAction = (name: TemplateAction) => boolean

/** 新增頁面所用的工具：另有讀取詳細頁的 vue/compiler-sfc */
export interface PageTools extends ProjectTools {
  sfc: SfcParser
}

// 表有的動作。沒有登記於 tableActions 時沒有任何動作，無法讀取時視為有全部的動作
async function readHasAction ({ ts, root }: ProjectTools, table: string): Promise<HasAction> {
  const [registry, actions] = await Promise.all([readProjectFile(root, ACTIONS_REGISTRY_FILE), readProjectFile(root, actionsFileOf(table))])
  const registered = registry !== null && (parseRegistry(ts, registry.text, ACTIONS_REGISTRY)?.entries.some(entry => entry.key === table) ?? false)
  if (!registered || actions === null) {
    return () => false
  }
  const names = readActionNames(ts, actions.text, actionsNameOf(table))
  return name => names === null || names.includes(name)
}

// 依位置的順序寫成物件的屬性，留空的位置不寫入。prefix 為 card 的層
function groupText (layout: ViewLayout, view: ViewSelection, prefix = ''): string[] {
  return VIEW_LAYOUTS[layout].positions.flatMap(({ id }) => {
    const key = view[id]
    return id.startsWith(prefix) && key !== undefined ? [`${propertyKeyText(id.slice(prefix.length))}: ${literalText(key)}`] : []
  })
}

function listViewText (layout: ListLayout, view: ViewSelection): string {
  return `{\n${groupText(layout, view).map(line => `    ${line},\n`).join('')}  }`
}

// 卡片的動作取自範本，表沒有的動作改為空位。都沒有時不寫入
function cardActionsText (template: string, has: HasAction): string | null {
  if (!has('edit') && !has('delete')) {
    return null
  }
  const actions = /^ {4}(actions: \w+ => \[.*\]),$/m.exec(template)?.[1]
  if (actions === undefined) {
    throw new SchemaEditError('範本中找不到卡片的動作。')
  }
  const edit = has('edit') ? actions : replaceOnce(actions, /\{ \.\.\.edit\(\w+\)[^}]*\}/, () => 'null')
  return has('delete') ? edit : replaceOnce(edit, /remove\(\w+\)/, () => 'null')
}

function cardViewText (template: string, view: ViewSelection, has: HasAction): string {
  const groups = ['header', 'body'].flatMap(name => {
    const lines = groupText('card', view, `${name}.`)
    return lines.length > 0 ? [`${name}: { ${lines.join(', ')} }`] : []
  })
  const actions = cardActionsText(template, has)
  return `{\n${[...groups, ...actions === null ? [] : [actions]].map(line => `    ${line},\n`).join('')}  }`
}

// 刪除 ListPage 或 DetailPage 的一個屬性，各屬性各佔一行
function removeAttribute (text: string, attribute: string): string {
  return replaceOnce(text, new RegExp(String.raw`^ +${attribute}=".*"\n`, 'm'), () => '')
}

// 依表有的動作，調整 useListPage、useActions 與 ListPage 的屬性
function adjustActions (template: string, layout: ListLayout, table: string, has: HasAction): string {
  const list = has('new') || has('bulkDelete')
  const names = [
    ...has('new') ? ['new: newAction'] : [],
    ...has('bulkDelete') ? ['bulkDelete'] : [],
    ...layout === 'card' && has('edit') ? ['edit'] : [],
    ...layout === 'card' && has('delete') ? ['delete: remove'] : [],
  ]
  let text = template
  if (!list) {
    text = replaceOnce(text, /, selection, match \} = useListPage/, () => ' } = useListPage')
  }
  if (!has('new')) {
    text = removeAttribute(text, ':fab')
  }
  if (!has('bulkDelete')) {
    text = removeAttribute(removeAttribute(text, ':app-bar'), ':selection')
    text = replaceOnce(text, /，以及長按多選$/m, () => '')
  }
  // 列表的範本以註解說明每一列的動作，表沒有這些動作時刪除
  if (layout !== 'card' && !has('edit') && !has('delete')) {
    text = replaceOnce(text, /^ +\/\/ 每一列的動作.*\n/m, () => '')
  }
  if (names.length === 0) {
    text = replaceOnce(text, /^ +import \{ useActions \} from .*\n/m, () => '')
    return replaceOnce(text, /(?:^ +\/\/.*\n)*^ +const \{.*\} = useActions\(.*\)\n\n/m, () => '')
  }
  const options = list ? ', { list: { selection, match } }' : ''
  return replaceOnce(text, /const \{.*\} = useActions\(.*\)$/m, () => `const { ${names.join(', ')} } = useActions('${table}'${options})`)
}

function titleText (text: string, title: string): string {
  return replaceOnce(text, /(\{ meta: \{ title: )'[^']*'/, (_all, before) => before + literalText(title))
}

// 引用畫面沒有網址，刪除整段 <route>。其他頁面寫入標題
function routeText (text: string, reference: boolean, title: string): string {
  return reference ? replaceOnce(text, /^<route[^>]*>[\s\S]*?<\/route>\n+/m, () => '') : titleText(text, title)
}

function listPageText (template: string, request: ListPageRequest, has: HasAction): string {
  const { table, layout, view, title, reference } = request
  let text = fromTemplate(template, table)
  const viewText = layout === 'card' ? cardViewText(text, view, has) : listViewText(layout, view)
  text = routeText(text, reference, title)
  text = replaceOnce(text, /(define(?:Card)?View\('\w+', )\{[\s\S]*?\n {2}\}\)/, (_all, before) => `${before}${viewText})`)
  text = replaceOnce(text, /^( +item=)"\w+"$/m, (_all, before) => `${before}"${layout}"`)
  return adjustActions(text, layout, table, has)
}

// 圖表頁：以小視窗的設定取代範本的圖表。範本中說明範例的文字刪除
function chartPageText (template: string, request: ChartPageRequest): string {
  const { table, title, reference, chart } = request
  let text = routeText(fromTemplate(template, table), reference, title)
  text = replaceOnce(text, /^( +\/\/ )各狀態的列數與金額的總和。/m, (_all, before) => before)
  return replaceOnce(text, /(defineChart\('\w+', )\{[\s\S]*?\n {2}\}\)/, (_all, before) => `${before}${chartObjectText(chart)})`)
}

// 詳細頁：依表有的動作調整 useActions 與 DetailPage 的屬性
function adjustDetailActions (template: string, table: string, has: HasAction): string {
  const names = [...has('delete') ? ['delete: remove'] : [], ...has('edit') ? ['edit'] : []]
  let text = template
  if (!has('delete')) {
    text = removeAttribute(text, ':app-bar')
    text = replaceOnce(text, /。刪除此列後自動離開$/m, () => '')
  }
  if (!has('edit')) {
    text = removeAttribute(text, ':fab')
  }
  if (names.length === 0) {
    text = replaceOnce(text, /^ +import \{ useActions \} from .*\n/m, () => '')
    return replaceOnce(text, /\n\n(?: +\/\/.*\n)* +const \{.*\} = useActions\(.*\)$/m, () => '')
  }
  return replaceOnce(text, /const \{.*\} = useActions\(.*\)$/m, () => `const { ${names.join(', ')} } = useActions('${table}')`)
}

function detailPageText (template: string, request: DetailPageRequest, has: HasAction): string {
  const { table, title, header } = request
  let text = titleText(fromTemplate(template, table), title)
  if (header === null) {
    text = replaceOnce(text, /^ +import \{ defineView \} from .*\n/m, () => '')
    text = replaceOnce(text, /\n\n(?: +\/\/.*\n)* +const header = defineView\(.*\)$/m, () => '')
    text = removeAttribute(text, ':header')
  } else {
    text = replaceOnce(text, /(const header = defineView\('\w+', )\{.*\}\)$/m, (_all, before) => `${before}{ ${groupText('header', header).join(', ')} })`)
  }
  return adjustDetailActions(text, table, has)
}

// 展開頁：依子表有的動作調整 useActions、useRecordPage 與 ListPage 的屬性
function adjustChildActions (template: string, layout: ListLayout, child: string, has: HasAction): string {
  const names = [
    ...has('new') ? ['new: newAction'] : [],
    ...layout === 'card' && has('edit') ? ['edit'] : [],
    ...layout === 'card' && has('delete') ? ['delete: remove'] : [],
  ]
  let text = template
  // 父列的 id 只用於新增的子列的預設值
  if (!has('new')) {
    text = removeAttribute(text, ':fab')
    text = replaceOnce(text, /^ +\/\/ 於此新增的子列.*\n/m, () => '')
    text = replaceOnce(text, /const \{ id, /, () => 'const { ')
    text = replaceOnce(text, /(useActions\('\w+'), \{ defaults: .*\}\)$/m, (_all, before) => `${before})`)
  }
  if (names.length === 0) {
    text = replaceOnce(text, /^ +import \{ useActions \} from .*\n/m, () => '')
    return replaceOnce(text, /\n\n +const \{.*\} = useActions\(.*\)$/m, () => '')
  }
  return replaceOnce(text, /const \{.*\} = useActions\('\w+'/, () => `const { ${names.join(', ')} } = useActions('${child}'`)
}

function childPageText (template: string, request: ChildPageSpec, has: HasAction): string {
  const { table, child, ref, layout, view, title } = request
  let text = titleText(fromTemplate(template, child).replaceAll('__parent__', table).replaceAll('__ref__', ref), title)
  if (layout === 'card') {
    text = replaceOnce(text, /(defineCardView\('\w+', )\{[\s\S]*?\n {2}\}\)/, (_all, before) => `${before}${cardViewText(text, view, has)})`)
  } else {
    text = replaceOnce(text, /(const view = defineView\('\w+', )\{.*\}\)$/m, (_all, before) => `${before}{ ${groupText(layout, view).join(', ')} })`)
    text = replaceOnce(text, /^( +item=)"\w+"$/m, (_all, before) => `${before}"${layout}"`)
  }
  return adjustChildActions(text, layout, child, has)
}

// 子表指向此表的 ref 欄位。沒有時為 null
function relationError (request: ChildRelationSpec, child: TableSummary): string | null {
  const column = child.columns.find(item => item.key === request.ref)
  return column?.type === 'ref' && !column.virtual && column.refTable === request.table
    ? null
    : `${request.child}.${request.ref} 不是指向 ${request.table} 的 ref 欄位。`
}

// 請求的內容不可使用時的原因。可以使用時為 null。summary 為各位置的欄位所屬的表，展開頁為子表
function requestError (request: NewPageRequest, summary: TableSummary, paths: readonly string[]): string | null {
  const reference = (request.kind === 'list' || request.kind === 'chart') && request.reference
  const error = (request.kind === 'child'
    ? childPageNameError(request.table, request.name, paths)
    : pageNameError(request.table, request.name, pageFolderOf(request), paths))
  ?? (!reference && request.title === '' ? '請輸入標題。' : null)
  ?? (request.kind === 'child' ? relationError(request, summary) : null)
  if (error !== null) {
    return error
  }
  if (request.kind === 'detail') {
    return request.header === null ? null : viewError('header', request.header, summary)
  }
  if (request.kind === 'chart') {
    return chartError(request.chart, summary)
  }
  return LIST_LAYOUTS.includes(request.layout) ? viewError(request.layout, request.view, summary) : `沒有版面 ${request.layout}。`
}

function templateOf (request: NewPageRequest): string {
  if (request.kind === 'detail' || request.kind === 'chart') {
    return request.kind
  }
  if (request.kind === 'child') {
    return childTemplateOf(request.layout)
  }
  return request.layout === 'card' ? 'card-list' : 'list'
}

function childTemplateOf (layout: ListLayout): string {
  return layout === 'card' ? 'child-card-list' : 'child-list'
}

function pageText (template: string, request: NewPageRequest, has: HasAction): string {
  if (request.kind === 'detail') {
    return detailPageText(template, request, has)
  }
  if (request.kind === 'chart') {
    return chartPageText(template, request)
  }
  return request.kind === 'child' ? childPageText(template, request, has) : listPageText(template, request, has)
}

// 加入子表區塊後的詳細頁，或無法加入的原因
type DetailEdit = { file: string, text: string, hash: string } | { reason: string }

async function detailEditOf ({ ts, root, sfc }: PageTools, request: ChildPageRequest): Promise<DetailEdit> {
  const file = detailPageFileOf(request.table)
  const detail = await readProjectFile(root, file)
  if (!detail) {
    return { reason: '這張表沒有詳細頁。' }
  }
  const edit = addChildList(sfc, ts, detail.text, { table: request.table, name: request.name, title: request.title })
  return edit.ok ? { file, text: edit.text, hash: detail.hash } : { reason: edit.reason }
}

// 父表的 Row 加入子列的 getter 與子表 Row 的型別匯入。父表或子表沒有 Row 介面，或已宣告時不修改
function childGetterText (ts: TypeScript, parent: string, child: string, request: ChildRelationSpec): string {
  const childRow = findSchemaNodes(ts, parseSource(ts, child)).row?.name.text
  if (childRow === undefined) {
    return parent
  }
  const text = addRowMember(ts, parent, `$${request.child}_${request.ref}`, `${childRow}[]`, true)
  return text === parent || request.child === request.table ? text : ensureNamedImport(ts, text, childRow, `./${request.child}`, true)
}

// 已讀取的父表的 schema 檔
interface ParentSchema {
  path: string
  text: string
  hash: string
}

// 寫入父表的 schema。已在別處修改時不寫入，回傳沒有加入的 getter 的說明
async function writeParentSchema (tools: PageTools, parent: ParentSchema, text: string, getters: string[], created: string): Promise<string | null> {
  if (text === parent.text) {
    return null
  }
  const written = await writeProjectFile(tools.root, parent.path, text, parent.hash, tools.format)
  return written.ok ? null : `已建立${created}，但父表的 schema 已在別處修改，沒有在 Row 中加入 ${getters.join('、')}。`
}

// 新的詳細頁中的一個子表區塊：新的展開頁（使用現有的展開頁時為 null）與子表的 schema
interface ChildBlock {
  block: ChildBlockRequest
  page: { file: string, text: string } | null
  schema: string
}

async function childBlockOf (tools: PageTools, request: DetailPageRequest, block: ChildBlockRequest, paths: readonly string[]): Promise<ChildBlock> {
  const { ts, root } = tools
  const schema = await readRequired(root, schemaFileOf(block.child))
  const summary = readTableSummary(ts, schema.text)
  const relation = { table: request.table, child: block.child, ref: block.ref }
  const file = pageFileOf(request.table, block.name, 'row')
  const error = relationError(relation, summary) ?? (block.title === '' ? '請輸入子表區塊的標題。' : null)
  if (error) {
    throw new SchemaEditError(error)
  }
  if (block.page === null) {
    const page = await readProjectFile(root, file)
    const getter = `$${block.child}_${block.ref}`
    if (!page) {
      throw new SchemaEditError(`找不到展開頁 ${block.name}.vue。`)
    }
    // getter 之後不可接著識別字的字元，例如 $line_orderItem 不算讀取 $line_order
    if (!new RegExp(`\\${getter}(?![\\w$])`).test(page.text)) {
      throw new SchemaEditError(`${block.name}.vue 沒有讀取 ${getter}，不是這條關聯的展開頁。`)
    }
    return { block, page: null, schema: schema.text }
  }
  const { layout, view } = block.page
  const pageError = childPageNameError(request.table, block.name, paths)
    ?? (LIST_LAYOUTS.includes(layout) ? viewError(layout, view, summary) : `沒有版面 ${layout}。`)
  if (pageError) {
    throw new SchemaEditError(pageError)
  }
  const [template, has] = await Promise.all([readTemplate(root, `pages/${childTemplateOf(layout)}.vue`), readHasAction(tools, block.child)])
  const text = childPageText(template, { ...relation, name: block.name, title: block.title, layout, view }, has)
  return { block, page: { file, text }, schema: schema.text }
}

// 詳細頁與其子表區塊：依序寫入新的展開頁、詳細頁與父表的 schema
async function createDetailPage (tools: PageTools, request: DetailPageRequest, text: string, parent: ParentSchema, paths: readonly string[]): Promise<NewPageResult> {
  const { ts, sfc } = tools
  const names = [request.name, ...request.children.map(block => block.name)]
  const repeated = names.find((name, index) => names.indexOf(name) !== index)
  if (repeated !== undefined) {
    throw new SchemaEditError(`檔名 ${repeated} 重複。`)
  }
  const blocks = await Promise.all(request.children.map(block => childBlockOf(tools, request, { ...block, title: block.title.trim() }, paths)))

  let detail = text
  for (const { block } of blocks) {
    const edit = addChildList(sfc, ts, detail, { table: request.table, name: block.name, title: block.title })
    if (!edit.ok) {
      throw new SchemaEditError(`範本的詳細頁無法加入子表區塊：${edit.reason}`)
    }
    detail = edit.text
  }
  const getters: string[] = []
  const parentText = blocks.reduce((current, { block, schema }) => {
    const next = childGetterText(ts, current, schema, { table: request.table, child: block.child, ref: block.ref })
    if (next !== current) {
      getters.push(`$${block.child}_${block.ref}`)
    }
    return next
  }, parent.text)

  const file = pageFileOf(request.table, request.name, 'row')
  const pages = blocks.flatMap(({ page }) => page === null ? [] : [page])
  for (const page of pages) {
    await writeOrFail(tools, page.file, page.text, null)
  }
  await writeOrFail(tools, file, detail, null)
  const notice = await writeParentSchema(tools, parent, parentText, getters, '頁面')
  return {
    created: [file, ...pages.map(page => page.file)],
    edited: notice === null && parentText !== parent.text ? [parent.path] : [],
    notice,
  }
}

/** 由列表、詳細頁、展開頁或圖表的範本建立頁面。詳細頁可一併建立子表區塊，展開頁可一併加入表的詳細頁 */
export async function createPage (tools: PageTools, input: NewPageRequest): Promise<NewPageResult> {
  const { ts, root } = tools
  if (!['list', 'detail', 'child', 'chart'].includes(input.kind)) {
    throw new SchemaEditError(`沒有頁面的種類 ${String((input as { kind: unknown }).kind)}。`)
  }
  const request = { ...input, title: input.title.trim() }
  // 各位置的欄位與動作屬於列出的表，展開頁為子表
  const listed = request.kind === 'child' ? request.child : request.table
  const [schema, parent, paths] = await Promise.all([readRequired(root, schemaFileOf(listed)), readRequired(root, schemaFileOf(request.table)), listProjectFiles(root)])
  const error = requestError(request, readTableSummary(ts, schema.text), paths)
  if (error) {
    throw new SchemaEditError(error)
  }

  // 先算出全部的內容，再寫入
  const [template, has] = await Promise.all([readTemplate(root, `pages/${templateOf(request)}.vue`), readHasAction(tools, listed)])
  const text = pageText(template, request, has)
  if (request.kind === 'detail') {
    return createDetailPage(tools, request, text, parent, paths)
  }
  const file = pageFileOf(request.table, request.name, pageFolderOf(request))
  if (request.kind !== 'child') {
    await writeOrFail(tools, file, text, null)
    return { created: [file], edited: [], notice: null }
  }
  const parentText = childGetterText(ts, parent.text, schema.text, request)
  const detail = request.insert ? await detailEditOf(tools, request) : null

  await writeOrFail(tools, file, text, null)
  const edited: string[] = []
  const notices: string[] = []
  const schemaNotice = await writeParentSchema(tools, parent, parentText, [`$${request.child}_${request.ref}`], '展開頁')
  if (schemaNotice !== null) {
    notices.push(schemaNotice)
  } else if (parentText !== parent.text) {
    edited.push(parent.path)
  }
  if (detail !== null) {
    let reason = 'reason' in detail ? detail.reason : null
    if (!('reason' in detail)) {
      const written = await writeProjectFile(root, detail.file, detail.text, detail.hash, tools.format)
      if (written.ok) {
        edited.push(detail.file)
      } else {
        reason = '詳細頁已在別處修改。'
      }
    }
    if (reason !== null) {
      notices.push(`已建立展開頁，但沒有在詳細頁加入子表區塊：${reason}`)
    }
  }
  return { created: [file], edited, notice: notices.length > 0 ? notices.join('\n') : null }
}
