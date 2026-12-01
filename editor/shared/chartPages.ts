// 由範本新增圖表頁：defineChart 的設定、各種圖表可用的項目、各角色可用的欄位與輸入的檢查
import type { TableColumn, TableSummary } from './api.ts'

export type ChartType = 'bar' | 'line' | 'pie' | 'doughnut' | 'polarArea' | 'radar' | 'stat' | 'scatter' | 'bubble'
export type DateUnit = 'year' | 'month' | 'day'
export type ChartStat = 'count' | 'sum' | 'avg' | 'min' | 'max'

/** 分組或系列。separator 為 null 時依欄位的設定 */
export interface ChartGroupSpec {
  key: string
  /** date 欄位以年、月或日為一組。其他欄位為 null */
  unit: DateUnit | null
  /** number、duration 的段數。null 為預設 */
  bins: number | null
  order: { by: 'group' | 'value', direction: 'asc' | 'desc' }
  /** 前幾組。null 為預設。系列沒有此項 */
  limit: number | null
  excludeBlank: boolean
  separator: boolean | null
}

/** 一個數值。type 為 null 時與圖表相同 */
export interface ChartValueSpec {
  stat: ChartStat
  /** 計算的欄位。數量為 null */
  key: string | null
  /** 標籤名稱。空白為框架的預設文字 */
  label: string
  percent: boolean
  separator: boolean | null
  type: 'bar' | 'line' | null
  axis: 'left' | 'right'
  sign: boolean
  suffix: string
  /** 數字的顏色的色名。null 為一般的文字顏色 */
  textColor: string | null
}

/** 一個指定的顏色。name 為圖上的名稱，「(空白)」與「其他」為 chartBlank 與 chartOthers */
export interface ChartColorSpec {
  name: string
  color: string
}

/** 小視窗中的圖表。只用於某些種類的項目，其他種類為 null、空陣列或 false */
export interface ChartSpec {
  type: ChartType
  group: ChartGroupSpec | null
  series: ChartGroupSpec | null
  x: string | null
  y: string | null
  r: string | null
  values: ChartValueSpec[]
  stacked: boolean
  horizontal: boolean
  colors: ChartColorSpec[]
}

interface ChartTypeInfo {
  title: string
  /** 分組：必填、可省略（stat），或沒有（scatter、bubble） */
  group: 'required' | 'optional' | null
  series: boolean
  limit: boolean
  /** 數值：多個、一個，或沒有（scatter、bubble） */
  values: 'many' | 'one' | null
  /** 有系列時只能有一個數值 */
  oneWithSeries: boolean
  /** 座標：x 與 y，bubble 另有半徑 */
  coordinates: 'xy' | 'xyr' | null
  /** 數值可改畫成 bar 或 line，並指定左右軸 */
  mixed: boolean
  /** 數值的 sign、suffix 與 textColor */
  format: boolean
  stacked: boolean
  horizontal: boolean
}

const grouped = { group: 'required', series: true, limit: false, values: 'many', oneWithSeries: false, coordinates: null, mixed: false, format: false, stacked: false, horizontal: false } as const
const point = { group: null, series: true, limit: false, values: null, oneWithSeries: false, mixed: false, format: false, stacked: false, horizontal: false } as const

/** 各種圖表於選單中的名稱與可用的項目，依選單的順序 */
export const CHART_TYPES: Readonly<Record<ChartType, ChartTypeInfo>> = {
  bar: { ...grouped, title: 'bar（長條圖）', limit: true, mixed: true, stacked: true, horizontal: true },
  line: { ...grouped, title: 'line（折線圖）', mixed: true, stacked: true },
  pie: { ...grouped, title: 'pie（圓餅圖）', limit: true, oneWithSeries: true },
  doughnut: { ...grouped, title: 'doughnut（甜甜圈圖）', limit: true, oneWithSeries: true },
  polarArea: { ...grouped, title: 'polarArea（極區圖）', series: false, limit: true, values: 'one' },
  radar: { ...grouped, title: 'radar（雷達圖）' },
  stat: { ...grouped, title: 'stat（文字統計）', group: 'optional', series: false, limit: true, format: true },
  scatter: { ...point, title: 'scatter（散佈圖）', coordinates: 'xy' },
  bubble: { ...point, title: 'bubble（泡泡圖）', coordinates: 'xyr' },
}

export const CHART_TYPE_KEYS = Object.keys(CHART_TYPES) as ChartType[]

export const DATE_UNITS: readonly { value: DateUnit, title: string }[] = [
  { value: 'year', title: '年' },
  { value: 'month', title: '月' },
  { value: 'day', title: '日' },
]

export const CHART_STATS: readonly { value: ChartStat, title: string }[] = [
  { value: 'count', title: '數量' },
  { value: 'sum', title: '總和' },
  { value: 'avg', title: '平均' },
  { value: 'min', title: '最小' },
  { value: 'max', title: '最大' },
]

/** 「(空白)」與「其他」於 colors 中的名稱 */
export const CHART_BLANK = 'chartBlank'
export const CHART_OTHERS = 'chartOthers'

const GROUP_TYPES = new Set(['select', 'boolean', 'date', 'number', 'duration'])
const VALUE_TYPES = new Set(['number', 'duration', 'boolean'])
const COORDINATE_TYPES = new Set(['number', 'date', 'duration'])
const BIN_TYPES = new Set(['number', 'duration'])
const STAT_LABELS: Readonly<Record<Exclude<ChartStat, 'count'>, string>> = { sum: '總和', avg: '平均', min: '最小', max: '最大' }

function columnsOfTypes (summary: TableSummary, types: ReadonlySet<string>): TableColumn[] {
  return summary.columns.filter(column => column.type !== null && types.has(column.type))
}

/** 可分組的欄位，含虛擬欄位 */
export function groupColumns (summary: TableSummary): TableColumn[] {
  return columnsOfTypes(summary, GROUP_TYPES)
}

/** 可計算的欄位 */
export function valueColumns (summary: TableSummary): TableColumn[] {
  return columnsOfTypes(summary, VALUE_TYPES)
}

/** 可作為座標的欄位。radius 為 bubble 的半徑，只限 number */
export function coordinateColumns (summary: TableSummary, radius = false): TableColumn[] {
  return columnsOfTypes(summary, radius ? new Set(['number']) : COORDINATE_TYPES)
}

function typeOf (summary: TableSummary, key: string | null): string | null {
  return summary.columns.find(column => column.key === key)?.type ?? null
}

/** 這個種類的圖表此時只能有一個數值 */
export function singleValue (spec: Pick<ChartSpec, 'type' | 'series'>): boolean {
  const info = CHART_TYPES[spec.type]
  return info.values === 'one' || (info.oneWithSeries && spec.series !== null)
}

/** 段數只用於 number 與 duration，千分位只用於 number */
export function groupOptionsOf (summary: TableSummary, key: string): { bins: boolean, separator: boolean, unit: boolean } {
  const type = typeOf(summary, key)
  return { bins: type !== null && BIN_TYPES.has(type), separator: type === 'number', unit: type === 'date' }
}

/** 一欄的分組或系列。date 預設以月為一組 */
export function defaultGroup (summary: TableSummary, key: string): ChartGroupSpec {
  return { key, unit: typeOf(summary, key) === 'date' ? 'month' : null, bins: null, order: { by: 'group', direction: 'asc' }, limit: null, excludeBlank: false, separator: null }
}

/** 換分組的欄位：保留排序、前幾組與空白的設定，新的欄位不適用的項目清除 */
export function changeGroupKey (group: ChartGroupSpec, key: string, summary: TableSummary): ChartGroupSpec {
  const options = groupOptionsOf(summary, key)
  return {
    ...group,
    key,
    unit: options.unit ? group.unit ?? 'month' : null,
    bins: options.bins ? group.bins : null,
    separator: options.separator ? group.separator : null,
  }
}

/** 一個數值。數量以外預設為第一個可計算的欄位 */
export function defaultValue (summary: TableSummary, stat: ChartStat = 'count'): ChartValueSpec {
  const key = stat === 'count' ? null : valueColumns(summary)[0]?.key ?? null
  return { stat, key, label: '', percent: false, separator: null, type: null, axis: 'left', sign: false, suffix: '', textColor: null }
}

/** 換統計：數量沒有欄位，百分比只用於數量與總和 */
export function changeValueStat (value: ChartValueSpec, stat: ChartStat, summary: TableSummary): ChartValueSpec {
  const key = stat === 'count' ? null : value.key ?? valueColumns(summary)[0]?.key ?? null
  const percent = value.percent && (stat === 'count' || stat === 'sum')
  return { ...value, stat, key, percent, suffix: typeOf(summary, key) === 'duration' ? '' : value.suffix }
}

/** 換欄位：duration 沒有單位 */
export function changeValueKey (value: ChartValueSpec, key: string, summary: TableSummary): ChartValueSpec {
  return { ...value, key, suffix: typeOf(summary, key) === 'duration' ? '' : value.suffix }
}

/** 新的圖表：bar，依第一個可分組的欄位，數值為數量 */
export function defaultChart (summary: TableSummary): ChartSpec {
  const key = groupColumns(summary)[0]?.key
  return {
    type: 'bar',
    group: key === undefined ? null : defaultGroup(summary, key),
    series: null,
    x: null,
    y: null,
    r: null,
    values: [defaultValue(summary)],
    stacked: false,
    horizontal: false,
    colors: [],
  }
}

// 只留此種類的數值可用的項目
function fitValue (value: ChartValueSpec, info: ChartTypeInfo): ChartValueSpec {
  return {
    ...value,
    type: info.mixed ? value.type : null,
    axis: info.mixed ? value.axis : 'left',
    sign: info.format && value.sign,
    suffix: info.format ? value.suffix : '',
    textColor: info.format ? value.textColor : null,
  }
}

/** 只留此種類可用的項目。只能有一個數值時只留第一個 */
export function fitChart (spec: ChartSpec, summary: TableSummary): ChartSpec {
  const info = CHART_TYPES[spec.type]
  const groupKey = groupColumns(summary)[0]?.key
  let group: ChartGroupSpec | null = null
  if (info.group !== null) {
    group = spec.group ?? (info.group === 'required' && groupKey !== undefined ? defaultGroup(summary, groupKey) : null)
  }
  const series = info.series ? spec.series : null
  let values: ChartValueSpec[] = []
  if (info.values !== null) {
    const kept = spec.values.length > 0 ? spec.values : [defaultValue(summary)]
    values = (singleValue({ type: spec.type, series }) ? kept.slice(0, 1) : kept).map(value => fitValue(value, info))
  }
  return {
    ...spec,
    group: group && !info.limit ? { ...group, limit: null } : group,
    series: series && { ...series, limit: null },
    x: info.coordinates === null ? null : spec.x,
    y: info.coordinates === null ? null : spec.y,
    r: info.coordinates === 'xyr' ? spec.r : null,
    values,
    stacked: info.stacked && spec.stacked,
    horizontal: info.horizontal && spec.horizontal,
  }
}

/** 換圖表的種類，保留新的種類可用的項目 */
export function changeChartType (spec: ChartSpec, type: ChartType, summary: TableSummary): ChartSpec {
  return fitChart({ ...spec, type }, summary)
}

/** 依組上色：圓餅類、只有一個數值且沒有系列的 bar，以及有分組的 stat。否則依 dataset 上色 */
export function colorsByGroup (spec: ChartSpec): boolean {
  if (['pie', 'doughnut', 'polarArea'].includes(spec.type)) {
    return true
  }
  if (spec.type === 'bar') {
    return spec.series === null && spec.values.length === 1 && spec.values[0]!.type === null
  }
  return spec.type === 'stat' && spec.group !== null
}

/** 數值的標籤名稱。空白時與框架的預設文字相同 */
export function valueLabelOf (value: ChartValueSpec, summary: TableSummary): string {
  if (value.label !== '') {
    return value.label
  }
  const column = summary.columns.find(item => item.key === value.key)
  if (value.stat === 'count' || !column) {
    return '數量'
  }
  const label = column.label ?? column.key
  if (column.type === 'boolean' && value.stat === 'sum') {
    return `${label}為「是」的${value.percent ? '比例' : '數量'}`
  }
  return `${label}的${STAT_LABELS[value.stat]}`
}

// 一欄的值於圖上的名稱：select 的選項，boolean 為否與是。其他欄位的名稱由資料決定
function namesOf (summary: TableSummary, key: string | undefined): string[] {
  const column = summary.columns.find(item => item.key === key)
  if (column?.type === 'boolean') {
    return ['否', '是']
  }
  return column?.type === 'select' ? column.options ?? [] : []
}

/** 顏色的名稱的建議：依組上色時為分組的值，否則為系列的值或各數值的標籤名稱 */
export function colorSuggestions (spec: ChartSpec, summary: TableSummary): { value: string, title: string }[] {
  let names: string[]
  if (colorsByGroup(spec)) {
    names = namesOf(summary, spec.group?.key)
  } else if (spec.series === null) {
    names = spec.values.map(value => valueLabelOf(value, summary))
  } else {
    names = namesOf(summary, spec.series.key)
  }
  return [
    ...[...new Set(names)].map(name => ({ value: name, title: name })),
    { value: CHART_BLANK, title: '(空白)' },
    { value: CHART_OTHERS, title: '其他' },
  ]
}

/** 欄位沒有列於 searchable 時的提示。無法讀取 searchable 時為 null */
export function searchableHint (key: string, summary: TableSummary): string | null {
  return summary.searchable === null || summary.searchable.includes(key) ? null : '未列於 searchable：點擊只標示高光，不篩選列。'
}

function columnName (summary: TableSummary, key: string | null): string {
  const column = summary.columns.find(item => item.key === key)
  return column?.label ?? key ?? ''
}

function isCount (value: number | null): boolean {
  return value === null || (Number.isInteger(value) && value > 0)
}

function groupError (group: ChartGroupSpec, summary: TableSummary, name: string, limit: boolean): string | null {
  if (!groupColumns(summary).some(column => column.key === group.key)) {
    return `${name}不能使用欄位 ${group.key}。`
  }
  const options = groupOptionsOf(summary, group.key)
  if (options.unit !== (group.unit !== null)) {
    return options.unit ? `請選擇${name}的單位。` : `${name}的欄位不是 date，沒有單位。`
  }
  if (group.bins !== null && (!options.bins || !isCount(group.bins))) {
    return `${name}的段數須為正整數，且只用於 number 與 duration。`
  }
  if (group.separator !== null && !options.separator) {
    return `${name}的千分位只用於 number。`
  }
  if (group.limit !== null && (!limit || !isCount(group.limit))) {
    return limit ? `${name}的前幾組須為正整數。` : `這種圖表的${name}沒有前幾組。`
  }
  return null
}

function valueError (value: ChartValueSpec, summary: TableSummary, info: ChartTypeInfo, index: number): string | null {
  const name = `第 ${index + 1} 個數值`
  if (value.stat === 'count' ? value.key !== null : !valueColumns(summary).some(column => column.key === value.key)) {
    return value.key === null ? `請選擇${name}的欄位。` : `${name}不能使用欄位 ${value.key}。`
  }
  if (value.percent && value.stat !== 'count' && value.stat !== 'sum') {
    return `${name}：百分比只用於數量與總和。`
  }
  if (value.percent && value.separator !== null) {
    return `${name}：百分比沒有千分位。`
  }
  if (!info.mixed && (value.type !== null || value.axis !== 'left')) {
    return `${name}：這種圖表不能改畫成其他種類或指定軸。`
  }
  if (!info.format && (value.sign || value.suffix !== '' || value.textColor !== null)) {
    return `${name}：正數加 +、單位與數字的顏色只用於 stat。`
  }
  if (value.suffix !== '' && typeOf(summary, value.key) === 'duration') {
    return `${name}：duration 沒有單位。`
  }
  return null
}

function groupsError (spec: ChartSpec, summary: TableSummary, info: ChartTypeInfo): string | null {
  if (info.group === 'required' && spec.group === null) {
    return '請選擇分組的欄位。'
  }
  if (info.group === null && spec.group !== null) {
    return '這種圖表沒有分組。'
  }
  if (!info.series && spec.series !== null) {
    return '這種圖表沒有系列。'
  }
  return (spec.group && groupError(spec.group, summary, '分組', info.limit))
    ?? (spec.series && groupError(spec.series, summary, '系列', false))
}

function coordinateError (spec: ChartSpec, summary: TableSummary, info: ChartTypeInfo): string | null {
  if (info.coordinates === null) {
    return spec.x === null && spec.y === null && spec.r === null ? null : '這種圖表沒有座標。'
  }
  if (info.coordinates === 'xy' && spec.r !== null) {
    return '這種圖表沒有半徑。'
  }
  const axes = [['x', 'X', false], ['y', 'Y', false], ...info.coordinates === 'xyr' ? [['r', '半徑', true] as const] : []] as const
  for (const [axis, name, radius] of axes) {
    const key = spec[axis]
    if (key === null) {
      return `請選擇${name}的欄位。`
    }
    if (!coordinateColumns(summary, radius).some(column => column.key === key)) {
      return `${name}不能使用欄位 ${columnName(summary, key)}。`
    }
  }
  return null
}

function valuesError (spec: ChartSpec, summary: TableSummary, info: ChartTypeInfo): string | null {
  if (info.values === null) {
    return spec.values.length > 0 ? '這種圖表沒有數值。' : null
  }
  if (spec.values.length === 0) {
    return '請至少加入一個數值。'
  }
  if (singleValue(spec) && spec.values.length > 1) {
    return info.values === 'one' ? '這種圖表只能有一個數值。' : '有系列時只能有一個數值。'
  }
  for (const [index, value] of spec.values.entries()) {
    const error = valueError(value, summary, info, index)
    if (error !== null) {
      return error
    }
  }
  return null
}

function colorsError (colors: readonly ChartColorSpec[]): string | null {
  const names = colors.map(color => color.name.trim())
  if (names.includes('')) {
    return '請輸入顏色的名稱。'
  }
  const repeated = names.find((name, index) => names.indexOf(name) !== index)
  return repeated === undefined ? null : `顏色的名稱 ${repeated} 重複。`
}

/** 圖表的設定不可使用時的原因。可以使用時為 null */
export function chartError (spec: ChartSpec, summary: TableSummary): string | null {
  const info = CHART_TYPES[spec.type]
  if (!info) {
    return `沒有圖表的種類 ${String(spec.type)}。`
  }
  const error = groupsError(spec, summary, info) ?? coordinateError(spec, summary, info) ?? valuesError(spec, summary, info)
  if (error !== null) {
    return error
  }
  if ((spec.stacked && !info.stacked) || (spec.horizontal && !info.horizontal)) {
    return '這種圖表沒有堆疊或橫向。'
  }
  return colorsError(spec.colors)
}
