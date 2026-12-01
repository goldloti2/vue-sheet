// 圖表頁：以小視窗的設定寫成 defineChart 的第二個參數。只寫入與預設不同的項目
import type { ChartGroupSpec, ChartSpec, ChartValueSpec } from '../shared/chartPages.ts'
import { literalText, propertyKeyText } from '../shared/schema.ts'

// 物件的屬性，略過值為 null 的項目
function objectText (entries: readonly (readonly [string, string | null])[]): string {
  return `{ ${entries.flatMap(([name, value]) => value === null ? [] : [`${name}: ${value}`]).join(', ')} }`
}

function optional<T> (value: T, fallback: T, text: (value: T) => string): string | null {
  return value === fallback ? null : text(value)
}

function groupText (group: ChartGroupSpec): string {
  const order = [
    ['by', optional(group.order.by, 'group', literalText)],
    ['direction', optional(group.order.direction, 'asc', literalText)],
  ] as const
  return objectText([
    ['key', literalText(group.key)],
    ['unit', optional(group.unit, null, unit => literalText(unit!))],
    ['bins', optional(group.bins, null, String)],
    ['order', order.some(([, value]) => value !== null) ? objectText(order) : null],
    ['limit', optional(group.limit, null, String)],
    ['excludeBlank', optional(group.excludeBlank, false, String)],
    ['separator', optional(group.separator, null, String)],
  ])
}

function valueText (value: ChartValueSpec, chartType: string): string {
  return objectText([
    ['stat', literalText(value.stat)],
    ['key', optional(value.key, null, key => literalText(key!))],
    ['label', optional(value.label.trim(), '', literalText)],
    ['percent', optional(value.percent, false, String)],
    ['separator', optional(value.separator, null, String)],
    ['type', value.type === null || value.type === chartType ? null : literalText(value.type)],
    ['axis', optional(value.axis, 'left', literalText)],
    ['sign', optional(value.sign, false, String)],
    ['suffix', optional(value.suffix.trim(), '', literalText)],
    ['textColor', optional(value.textColor, null, color => literalText(color!))],
  ])
}

/** defineChart 的第二個參數，各屬性各佔一行 */
export function chartObjectText (spec: ChartSpec): string {
  const colors = spec.colors.map(color => `${propertyKeyText(color.name.trim())}: ${literalText(color.color)}`)
  const lines = [
    `type: ${literalText(spec.type)}`,
    ...spec.group ? [`group: ${groupText(spec.group)}`] : [],
    ...spec.series ? [`series: ${groupText(spec.series)}`] : [],
    ...(['x', 'y', 'r'] as const).flatMap(axis => {
      const key = spec[axis]
      return key === null ? [] : [`${axis}: ${literalText(key)}`]
    }),
    ...spec.values.length > 0 ? [`values: [${spec.values.map(value => valueText(value, spec.type)).join(', ')}]`] : [],
    ...spec.stacked ? ['stacked: true'] : [],
    ...spec.horizontal ? ['horizontal: true'] : [],
    ...colors.length > 0 ? [`colors: { ${colors.join(', ')} }`] : [],
  ]
  return `{\n${lines.map(line => `    ${line},\n`).join('')}  }`
}
