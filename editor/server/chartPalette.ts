// 讀取框架的圖表色盤：vue-build/src/components/ui/chart/chartConfig.ts 的 CHART_PALETTE
import type { TypeScript } from './vueBuild.ts'
import { parseSource, unwrap } from './schema/schemaModel.ts'
import { constantOf } from './topLevelConstants.ts'

/** 框架的檔案，只讀取 */
export const CHART_CONFIG_FILE = 'vue-build/src/components/ui/chart/chartConfig.ts'

/** 色名對應色值，依色盤的順序。只讀取以字串直接寫值的項目，找不到時為空物件 */
export function readChartPalette (ts: TypeScript, text: string): Record<string, string> {
  const source = parseSource(ts, text)
  const node = constantOf(ts, source, 'CHART_PALETTE')
  const value = node ? unwrap(ts, node) : null
  if (!value || !ts.isObjectLiteralExpression(value)) {
    return {}
  }
  return Object.fromEntries(value.properties.flatMap(property => {
    if (!ts.isPropertyAssignment(property) || !ts.isStringLiteral(property.initializer)) {
      return []
    }
    const name = ts.isIdentifier(property.name) || ts.isStringLiteral(property.name) ? property.name.text : null
    return name === null ? [] : [[name, property.initializer.text]]
  }))
}
