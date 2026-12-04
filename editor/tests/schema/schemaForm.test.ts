import type { SchemaTestContext } from './setup'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseSchema } from '../../server/schema/schemaModel'
import { columnKeyError } from '../../shared/schema'
import { childBlockOptions, columnOptions, columnRows, idCandidates, idHeaderOfSchema, idPrefix, keyListItems, propertyBefore, sortItems, sourceOf, usedColumnKeys } from '../../shared/schemaForm'
import { loadSchemaTestContext } from './setup'

let context: SchemaTestContext

beforeAll(async () => {
  context = await loadSchemaTestContext()
}, 30_000)

const OTHER = `import type { TableSchema } from '../types'
export const s: TableSchema = {
  tableLabel: 'a',
  idColumn: 'n',
  newId: () => 'x',
  columns: [{ key: 'n', type: 'number', showIf: row => true }, COLUMN],
  virtualColumns: [{ key: 'v', type: 'text', value: row => '' }],
  searchable: KEYS,
  defaultSort: [{ key: 'n', direction: DIRECTION }],
}
`

describe('schema form', () => {
  it('lists the real columns before the virtual ones', () => {
    const rows = columnRows(parseSchema(context.ts, OTHER))

    expect(rows.map(row => [row.path.join('.'), row.key, row.code])).toEqual([
      ['columns.0', 'n', null],
      ['columns.1', null, 'COLUMN'],
      ['virtualColumns.0', 'v', null],
    ])
  })

  it('offers real columns with string values as the primary key', () => {
    const rows = columnRows(parseSchema(context.ts, context.template))

    expect(idCandidates(rows, context.columnTypes)).toEqual(['code', 'name', 'status'])
  })

  it('reads the key lists and the default sort', () => {
    const template = parseSchema(context.ts, context.template)
    const other = parseSchema(context.ts, OTHER)

    expect(keyListItems(template, 'sortable')).toEqual(['date', 'amount'])
    expect(keyListItems(other, 'sortable')).toBeNull()
    expect(keyListItems(other, 'searchable')).toBeUndefined()
    expect(sortItems(template)).toEqual([{ key: 'date', direction: 'asc' }])
    expect(sortItems(other)).toBeUndefined()
  })

  it('reads the prefix of prefixedId', () => {
    expect(idPrefix(parseSchema(context.ts, context.template))).toBe('TPL')
    expect(idPrefix(parseSchema(context.ts, OTHER))).toBeNull()
    expect(idPrefix(parseSchema(context.ts, 'const s = { tableLabel: \'a\' }'))).toBe('')
  })

  it('finds the property to add a new one after', () => {
    const other = parseSchema(context.ts, OTHER)

    expect(propertyBefore(other, 'formOrder')).toBe('searchable')
    expect(propertyBefore(other, 'formatRules')).toBe('defaultSort')
    expect(propertyBefore(other, 'tableLabel')).toBeUndefined()
  })

  it('shows columns by label and falls back to the key', () => {
    expect(columnOptions(columnRows(parseSchema(context.ts, context.template))).slice(0, 2)).toEqual([
      { title: '編號', value: 'code' },
      { title: '名稱', value: 'name' },
    ])
    expect(columnOptions(columnRows(parseSchema(context.ts, OTHER)))).toEqual([{ title: 'n', value: 'n' }, { title: 'v', value: 'v' }])
  })

  it('offers the getters of child rows as child list blocks of the detail order', () => {
    const text = `import type { TableSchema } from '../types'
export interface OrderRow {
  id: string
  readonly $line_order: LineRow[]
  readonly $note_order: readonly NoteRow[]
  readonly $gift_order: Array<GiftRow>
  readonly $customer?: CustomerRow
}
export const orderSchema: TableSchema<OrderRow> = { tableLabel: 'a', idColumn: 'id', columns: [] }
`
    const relations = [{ child: 'line', ref: 'order', title: '明細（訂單）' }]

    expect(childBlockOptions(parseSchema(context.ts, text), relations)).toEqual([
      { title: '子表區塊：明細（訂單）', value: '$line_order' },
      { title: '子表區塊：$note_order', value: '$note_order' },
      { title: '子表區塊：$gift_order', value: '$gift_order' },
    ])
    expect(childBlockOptions(parseSchema(context.ts, OTHER), relations)).toEqual([])
  })

  it('reads the source of a value', () => {
    const rows = columnRows(parseSchema(context.ts, OTHER))
    const showIf = rows[0]?.object?.properties.find(property => property.name === 'showIf')?.value

    expect(sourceOf(OTHER, showIf)).toBe('row => true')
    expect(sourceOf(OTHER, undefined)).toBeNull()
  })

  it('lists the keys of the columns and the Row members', () => {
    const keys = usedColumnKeys(parseSchema(context.ts, context.template))

    expect(keys).toEqual(['code', 'name', 'amount', 'date', 'status'])
    expect(usedColumnKeys(null)).toEqual([])
  })

  it('checks a new column key', () => {
    expect(columnKeyError('note', ['name'])).toBeNull()
    expect(columnKeyError('', [])).toBe('請輸入 key。')
    expect(columnKeyError('note-1', [])).toMatch(/^key 只能使用/)
    expect(columnKeyError('id', [])).toMatch(/^id 為/)
    expect(columnKeyError('name', ['name'])).toBe('已有欄位 name。')
  })

  it('reads the Sheet header of the primary key column', () => {
    expect(idHeaderOfSchema(parseSchema(context.ts, context.template))).toBe('TPL-ID')
    expect(idHeaderOfSchema(parseSchema(context.ts, context.template.replace('idColumn: \'code\'', 'idColumn: \'name\'')))).toBe('名稱')
    expect(idHeaderOfSchema(parseSchema(context.ts, OTHER))).toBeNull()
  })
})
