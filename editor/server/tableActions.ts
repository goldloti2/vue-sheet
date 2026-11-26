// 讀取表的動作檔中 use表名Actions 回傳的動作
import type { TypeScript } from './vueBuild.ts'
import type TS from 'typescript'
import { parseSource, propertyName, unwrap } from './schema/schemaModel.ts'

/** 動作的名稱。找不到函數，或回傳的不是以物件直接寫成時為 null */
export function readActionNames (ts: TypeScript, text: string, functionName: string): string[] | null {
  const source = parseSource(ts, text)
  const declaration = source.statements.find((statement): statement is TS.FunctionDeclaration =>
    ts.isFunctionDeclaration(statement) && statement.name?.text === functionName)
  const returned = declaration?.body?.statements.findLast(statement => ts.isReturnStatement(statement))?.expression
  const object = returned && unwrap(ts, returned)
  if (!object || !ts.isObjectLiteralExpression(object)) {
    return null
  }
  const names = object.properties.map(property => propertyName(ts, property))
  return names.every(name => name !== null) ? names : null
}
