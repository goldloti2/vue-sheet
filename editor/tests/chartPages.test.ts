import type { TableSummary } from '../shared/api'
import type { ChartSpec, ChartValueSpec } from '../shared/chartPages'
import { describe, expect, it } from 'vitest'
import {
  changeChartType,
  changeGroupKey,
  changeValueKey,
  changeValueStat,
  CHART_BLANK,
  CHART_OTHERS,
  chartError,
  colorsByGroup,
  colorSuggestions,
  coordinateColumns,
  defaultChart,
  defaultGroup,
  defaultValue,
  groupColumns,
  searchableHint,
  valueColumns,
  valueLabelOf,
} from '../shared/chartPages'

function column (key: string, type: string, label: string | null = null, options: string[] | null = null): TableSummary['columns'][number] {
  return { key, label, type, virtual: false, header: null, refTable: null, options }
}

const summary: TableSummary = {
  label: '訂單',
  variable: 'orderSchema',
  virtual: false,
  idColumn: null,
  labelColumn: 'title',
  searchable: ['status', 'paid'],
  columns: [
    column('title', 'text', '品名'),
    column('status', 'select', '狀態', ['新', '完成']),
    column('paid', 'boolean', '已付'),
    column('date', 'date', '日期'),
    column('total', 'number', '總額'),
    column('time', 'duration', '時間'),
    column('photo', 'image'),
    { ...column('level', 'select', '級距', ['高', '低']), virtual: true },
  ],
}

const value = (patch: Partial<ChartValueSpec> = {}): ChartValueSpec => ({ ...defaultValue(summary), ...patch })

function chartOf (patch: Partial<ChartSpec> = {}): ChartSpec {
  return { ...defaultChart(summary), ...patch }
}

describe('columns of each role', () => {
  it('lists the columns that can group, count and place a point', () => {
    expect(groupColumns(summary).map(item => item.key)).toEqual(['status', 'paid', 'date', 'total', 'time', 'level'])
    expect(valueColumns(summary).map(item => item.key)).toEqual(['paid', 'total', 'time'])
    expect(coordinateColumns(summary).map(item => item.key)).toEqual(['date', 'total', 'time'])
    expect(coordinateColumns(summary, true).map(item => item.key)).toEqual(['total'])
  })
})

describe('defaults', () => {
  it('groups a bar chart by the first column that can group and counts the rows', () => {
    expect(defaultChart(summary)).toMatchObject({ type: 'bar', group: { key: 'status', unit: null }, values: [{ stat: 'count', key: null }], colors: [] })
  })

  it('groups a date column by month', () => {
    expect(defaultGroup(summary, 'date').unit).toBe('month')
  })

  it('has no group when no column can group', () => {
    expect(defaultChart({ ...summary, columns: [column('title', 'text')] }).group).toBeNull()
  })
})

describe('changes', () => {
  it('keeps the order and clears the items the new column cannot use', () => {
    const group = { ...defaultGroup(summary, 'total'), bins: 3, separator: true, order: { by: 'value', direction: 'desc' } as const }

    expect(changeGroupKey(group, 'date', summary)).toMatchObject({ key: 'date', unit: 'month', bins: null, separator: null, order: { by: 'value', direction: 'desc' } })
    expect(changeGroupKey(group, 'time', summary)).toMatchObject({ bins: 3, separator: null })
  })

  it('has no column for a count and no percent for an average', () => {
    expect(changeValueStat(value(), 'avg', summary)).toMatchObject({ stat: 'avg', key: 'paid' })
    expect(changeValueStat(value({ percent: true }), 'avg', summary).percent).toBe(false)
    expect(changeValueStat(value({ stat: 'sum', key: 'total' }), 'count', summary).key).toBeNull()
  })

  it('has no suffix for a duration', () => {
    expect(changeValueKey(value({ stat: 'sum', key: 'total', suffix: '元' }), 'time', summary).suffix).toBe('')
  })

  it('keeps one value when the new type has room for one', () => {
    const chart = chartOf({ values: [value(), value({ stat: 'sum', key: 'total', type: 'line', axis: 'right' })] })

    expect(changeChartType(chart, 'polarArea', summary).values).toEqual([value()])
    expect(changeChartType(chart, 'line', summary).values[1]).toMatchObject({ type: 'line', axis: 'right' })
    expect(changeChartType(chart, 'radar', summary).values[1]).toMatchObject({ type: null, axis: 'left' })
    expect(changeChartType({ ...chart, series: defaultGroup(summary, 'paid') }, 'pie', summary).values).toHaveLength(1)
  })

  it('clears the items the new type does not have', () => {
    const chart = chartOf({ series: defaultGroup(summary, 'paid'), stacked: true, horizontal: true, group: { ...defaultGroup(summary, 'status'), limit: 3 } })

    expect(changeChartType(chart, 'line', summary)).toMatchObject({ stacked: true, horizontal: false, group: { limit: null } })
    expect(changeChartType(chart, 'stat', summary)).toMatchObject({ series: null, stacked: false })
    expect(changeChartType(chart, 'scatter', summary)).toMatchObject({ group: null, values: [], series: { key: 'paid' } })
  })

  it('groups again after a stat without group', () => {
    const stat = changeChartType(chartOf({ group: null, type: 'stat' }), 'bar', summary)

    expect(stat.group?.key).toBe('status')
    expect(changeChartType(chartOf({ type: 'stat', group: null }), 'stat', summary).group).toBeNull()
  })
})

describe('chartError', () => {
  it('accepts the default chart', () => {
    expect(chartError(defaultChart(summary), summary)).toBeNull()
  })

  it.each<[string, Partial<ChartSpec>, string]>([
    ['a missing group', { group: null }, '請選擇分組的欄位。'],
    ['a date without unit', { group: { ...defaultGroup(summary, 'date'), unit: null } }, '請選擇分組的單位。'],
    ['a text column', { group: defaultGroup(summary, 'title') }, '分組不能使用欄位 title。'],
    ['bins of a select', { group: { ...defaultGroup(summary, 'status'), bins: 3 } }, '段數'],
    ['a limit of a line chart', { type: 'line', group: { ...defaultGroup(summary, 'status'), limit: 3 } }, '這種圖表的分組沒有前幾組。'],
    ['a limit that is not a count', { group: { ...defaultGroup(summary, 'status'), limit: 0 } }, '分組的前幾組須為正整數。'],
    ['two values of a polar area chart', { type: 'polarArea', values: [value(), value()] }, '這種圖表只能有一個數值。'],
    ['two values of a pie chart with series', { type: 'pie', series: defaultGroup(summary, 'paid'), values: [value(), value()] }, '有系列時只能有一個數值。'],
    ['a missing radius', { type: 'bubble', group: null, values: [], x: 'total', y: 'date' }, '請選擇半徑的欄位。'],
    ['a date radius', { type: 'bubble', group: null, values: [], x: 'total', y: 'date', r: 'date' }, '半徑不能使用欄位 日期。'],
    ['a value of a scatter chart', { type: 'scatter', group: null, x: 'total', y: 'date' }, '這種圖表沒有數值。'],
    ['a percent of an average', { values: [value({ stat: 'avg', key: 'total', percent: true })] }, '百分比只用於數量與總和。'],
    ['a suffix of a bar chart', { values: [value({ suffix: '件' })] }, '只用於 stat'],
    ['a suffix of a duration', { type: 'stat', values: [value({ stat: 'sum', key: 'time', suffix: '秒' })] }, 'duration 沒有單位。'],
    ['a horizontal line chart', { type: 'line', horizontal: true }, '這種圖表沒有堆疊或橫向。'],
    ['a color without name', { colors: [{ name: ' ', color: 'red' }] }, '請輸入顏色的名稱。'],
    ['a repeated color name', { colors: [{ name: '新', color: 'red' }, { name: '新', color: 'blue' }] }, '顏色的名稱 新 重複。'],
  ])('rejects %s', (_name, patch, message) => {
    expect(chartError(chartOf(patch), summary)).toContain(message)
  })

  it('accepts a stat without group and a scatter chart', () => {
    expect(chartError(chartOf({ type: 'stat', group: null }), summary)).toBeNull()
    expect(chartError(chartOf({ type: 'scatter', group: null, values: [], x: 'total', y: 'date' }), summary)).toBeNull()
  })
})

describe('colors', () => {
  it('colors the groups of a pie chart and a bar chart with one value', () => {
    expect(colorsByGroup(chartOf({ type: 'pie' }))).toBe(true)
    expect(colorsByGroup(chartOf())).toBe(true)
    expect(colorsByGroup(chartOf({ values: [value(), value()] }))).toBe(false)
    expect(colorsByGroup(chartOf({ type: 'stat', group: null }))).toBe(false)
  })

  it('suggests the options of the group or the names of the values', () => {
    const names = (chart: ChartSpec) => colorSuggestions(chart, summary).map(item => item.value)

    expect(names(chartOf())).toEqual(['新', '完成', CHART_BLANK, CHART_OTHERS])
    expect(names(chartOf({ type: 'pie', group: defaultGroup(summary, 'paid') }))).toEqual(['否', '是', CHART_BLANK, CHART_OTHERS])
    expect(names(chartOf({ type: 'line', values: [value(), value({ stat: 'sum', key: 'total' })] }))).toEqual(['數量', '總額的總和', CHART_BLANK, CHART_OTHERS])
    expect(names(chartOf({ type: 'line', series: defaultGroup(summary, 'level') }))).toEqual(['高', '低', CHART_BLANK, CHART_OTHERS])
  })

  it('names a value like the framework', () => {
    expect(valueLabelOf(value({ stat: 'sum', key: 'paid', percent: true }), summary)).toBe('已付為「是」的比例')
    expect(valueLabelOf(value({ stat: 'max', key: 'total', label: '最高' }), summary)).toBe('最高')
  })
})

describe('searchableHint', () => {
  it('notes a column that is not searchable', () => {
    expect(searchableHint('status', summary)).toBeNull()
    expect(searchableHint('date', summary)).toContain('searchable')
    expect(searchableHint('date', { ...summary, searchable: null })).toBeNull()
  })
})
