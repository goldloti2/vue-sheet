// 由範本新增頁面，立即寫入
import type { ListLayout, NewPageRequest, NewPageResult, ViewSelection } from '../shared/pageFiles.ts'
import type { ProjectTools } from './templates.ts'
import { LIST_LAYOUTS, pageFileOf, pageNameError, viewError } from '../shared/pageFiles.ts'
import { literalText, propertyKeyText } from '../shared/schema.ts'
import { schemaFileOf } from '../shared/tableFiles.ts'
import { ACTIONS_REGISTRY_FILE, actionsFileOf, actionsNameOf } from '../shared/tableKeys.ts'
import { readProjectFile } from './files.ts'
import { listProjectFiles } from './projectFiles.ts'
import { ACTIONS_REGISTRY, parseRegistry } from './schema/registry.ts'
import { SchemaEditError } from './schema/schemaEdits.ts'
import { readActionNames } from './tableActions.ts'
import { readTableSummary } from './tableSummaries.ts'
import { fromTemplate, readRequired, readTemplate, replaceOnce, writeOrFail } from './templates.ts'

// 範本的列表頁用到的動作
type TemplateAction = 'new' | 'bulkDelete' | 'edit' | 'delete'
type HasAction = (name: TemplateAction) => boolean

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
function groupText (layout: ListLayout, view: ViewSelection, prefix = ''): string[] {
  return LIST_LAYOUTS[layout].positions.flatMap(({ id }) => {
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
  const actions = /^ {4}(actions: row => \[.*\]),$/m.exec(template)?.[1]
  if (actions === undefined) {
    throw new SchemaEditError('範本中找不到卡片的動作。')
  }
  const edit = has('edit') ? actions : replaceOnce(actions, /\{ \.\.\.edit\(row\)[^}]*\}/, () => 'null')
  return has('delete') ? edit : replaceOnce(edit, /remove\(row\)/, () => 'null')
}

function cardViewText (template: string, view: ViewSelection, has: HasAction): string {
  const groups = ['header', 'body'].flatMap(name => {
    const lines = groupText('card', view, `${name}.`)
    return lines.length > 0 ? [`${name}: { ${lines.join(', ')} }`] : []
  })
  const actions = cardActionsText(template, has)
  return `{\n${[...groups, ...actions === null ? [] : [actions]].map(line => `    ${line},\n`).join('')}  }`
}

// 刪除 ListPage 的一個屬性，各屬性各佔一行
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

function listPageText (template: string, request: NewPageRequest, has: HasAction): string {
  const { table, layout, view, title, reference } = request
  let text = fromTemplate(template, table)
  const viewText = layout === 'card' ? cardViewText(text, view, has) : listViewText(layout, view)
  // 引用畫面沒有網址，刪除整段 <route>
  text = reference
    ? replaceOnce(text, /^<route[^>]*>[\s\S]*?<\/route>\n+/m, () => '')
    : replaceOnce(text, /(\{ meta: \{ title: )'[^']*'/, (_all, before) => before + literalText(title))
  text = replaceOnce(text, /(define(?:Card)?View\('\w+', )\{[\s\S]*?\n {2}\}\)/, (_all, before) => `${before}${viewText})`)
  text = replaceOnce(text, /^( +item=)"\w+"$/m, (_all, before) => `${before}"${layout}"`)
  return adjustActions(text, layout, table, has)
}

/** 由列表的範本建立頁面 */
export async function createPage (tools: ProjectTools, input: NewPageRequest): Promise<NewPageResult> {
  const { ts, root } = tools
  const request = { ...input, title: input.title.trim() }
  const schema = await readRequired(root, schemaFileOf(request.table))
  const summary = readTableSummary(ts, schema.text)
  const error = pageNameError(request.table, request.name, request.reference, await listProjectFiles(root))
    ?? (!request.reference && request.title === '' ? '請輸入標題。' : null)
    ?? (Object.hasOwn(LIST_LAYOUTS, request.layout) ? viewError(request.layout, request.view, summary) : `沒有版面 ${request.layout}。`)
  if (error) {
    throw new SchemaEditError(error)
  }

  const [template, has] = await Promise.all([
    readTemplate(root, `pages/${request.layout === 'card' ? 'card-list' : 'list'}.vue`),
    readHasAction(tools, request.table),
  ])
  const file = pageFileOf(request.table, request.name, request.reference)
  await writeOrFail(tools, file, listPageText(template, request, has), null)
  return { created: [file] }
}
