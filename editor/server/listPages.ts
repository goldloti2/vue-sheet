// 列表的範本：表有的動作、版面的各位置，以及列表頁與頁籤用列表的內容
import type { ListLayout, ListPageRequest, TabListRequest, ViewLayout, ViewSelection } from '../shared/pageFiles.ts'
import type { ProjectTools } from './templates.ts'
import { VIEW_LAYOUTS } from '../shared/pageFiles.ts'
import { literalText, propertyKeyText } from '../shared/schema.ts'
import { ACTIONS_REGISTRY_FILE, actionsFileOf, actionsNameOf } from '../shared/tableKeys.ts'
import { readProjectFile } from './files.ts'
import { ACTIONS_REGISTRY, parseRegistry } from './schema/registry.ts'
import { SchemaEditError } from './schema/schemaEdits.ts'
import { readActionNames } from './tableActions.ts'
import { fromTemplate, replaceOnce, routeText } from './templates.ts'

// 範本的列表頁與詳細頁用到的動作
type TemplateAction = 'new' | 'bulkDelete' | 'edit' | 'delete'
export type HasAction = (name: TemplateAction) => boolean

/** 表有的動作。沒有登記於 tableActions 時沒有任何動作，無法讀取時視為有全部的動作 */
export async function readHasAction ({ ts, root }: ProjectTools, table: string): Promise<HasAction> {
  const [registry, actions] = await Promise.all([readProjectFile(root, ACTIONS_REGISTRY_FILE), readProjectFile(root, actionsFileOf(table))])
  const registered = registry !== null && (parseRegistry(ts, registry.text, ACTIONS_REGISTRY)?.entries.some(entry => entry.key === table) ?? false)
  if (!registered || actions === null) {
    return () => false
  }
  const names = readActionNames(ts, actions.text, actionsNameOf(table))
  return name => names === null || names.includes(name)
}

/** 依位置的順序寫成物件的屬性，留空的位置不寫入。prefix 為 card 的層 */
export function groupText (layout: ViewLayout, view: ViewSelection, prefix = ''): string[] {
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

export function cardViewText (template: string, view: ViewSelection, has: HasAction): string {
  const groups = ['header', 'body'].flatMap(name => {
    const lines = groupText('card', view, `${name}.`)
    return lines.length > 0 ? [`${name}: { ${lines.join(', ')} }`] : []
  })
  const actions = cardActionsText(template, has)
  return `{\n${[...groups, ...actions === null ? [] : [actions]].map(line => `    ${line},\n`).join('')}  }`
}

/** 刪除 ListPage 或 DetailPage 的一個屬性，各屬性各佔一行 */
export function removeAttribute (text: string, attribute: string): string {
  return replaceOnce(text, new RegExp(String.raw`^ +${attribute}=".*"\n`, 'm'), () => '')
}

// 依表有的動作，調整 useListPage、useActions 與 ListPage 的屬性。說明動作的註解只有部分範本有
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
    text = text.replace(/，以及長按多選$/m, '')
  }
  if (layout !== 'card' && !has('edit') && !has('delete')) {
    text = text.replace(/^ +\/\/ 每一列的動作.*\n/m, '')
  }
  if (names.length === 0) {
    text = replaceOnce(text, /^ +import \{ useActions \} from .*\n/m, () => '')
    return replaceOnce(text, /(?:^ +\/\/.*\n)*^ +const \{.*\} = useActions\(.*\)\n\n/m, () => '')
  }
  const options = list ? ', { list: { selection, match } }' : ''
  return replaceOnce(text, /const \{.*\} = useActions\(.*\)$/m, () => `const { ${names.join(', ')} } = useActions('${table}'${options})`)
}

// 寫入版面的各位置，並依表有的動作調整。defineView 於範本中可寫在一行或多行
function layoutText (template: string, table: string, layout: ListLayout, view: ViewSelection, has: HasAction): string {
  const viewText = layout === 'card' ? cardViewText(template, view, has) : listViewText(layout, view)
  let text = replaceOnce(template, /(define(?:Card)?View\('\w+', )(?:\{[^\n]*\}\)|\{[\s\S]*?\n {2}\}\))/, (_all, before) => `${before}${viewText})`)
  text = replaceOnce(text, /^( +item=)"\w+"$/m, (_all, before) => `${before}"${layout}"`)
  return adjustActions(text, layout, table, has)
}

/** 由範本的列表頁產生的內容 */
export function listPageText (template: string, request: ListPageRequest, has: HasAction): string {
  const { table, layout, view, title, reference } = request
  return layoutText(routeText(fromTemplate(template, table), reference, title), table, layout, view, has)
}

/** 依欄位分頁籤的列表的範本 */
export function tabListTemplateOf (layout: ListLayout): string {
  return layout === 'card' ? 'pages/_ref/card-list.vue' : 'pages/_ref/list.vue'
}

/** 由範本的頁籤用列表產生的內容：範本的 status 改為所選的欄位。boolean 欄位沒有傳入時為 undefined，不篩選 */
export function tabListText (template: string, table: string, column: { key: string, type: string | null }, list: TabListRequest, has: HasAction): string {
  const { key } = column
  const boolean = column.type === 'boolean'
  let text = layoutText(fromTemplate(template, table), table, list.layout, list.view, has)
  text = replaceOnce(text, /^( +\/\/ )status：/m, (_all, before) => `${before}${key}：`)
  text = replaceOnce(text, /^( +)status\?: string$/m, (_all, indent) => `${indent}${key}?: ${boolean ? 'boolean' : 'string'}`)
  text = replaceOnce(text, /const \{ status, /, () => `const { ${key}${boolean ? ' = undefined' : ''}, `)
  return replaceOnce(text, /\(\{ status, /, () => `({ ${key}, `)
}
