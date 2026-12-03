// 專案檔案之間的匯入：匯入的路徑對應的檔案、匯入某個檔案的檔案，以及改變匯入的路徑
import type { SfcParser } from './childListEdits.ts'
import type { TypeScript } from './vueBuild.ts'
import type TS from 'typescript'
import path from 'node:path'
import { readProjectFile } from './files.ts'

const SRC_DIR = 'vue-build/src/'

/** 讀取匯入所用的工具 */
export interface ImportTools {
  sfc: SfcParser
  ts: TypeScript
  root: string
}

/** 匯入的路徑對應的檔案。@/ 與相對路徑以外為 null */
export function resolveImport (from: string, specifier: string): string | null {
  if (specifier.startsWith('@/')) {
    return `${SRC_DIR}${specifier.slice('@/'.length)}`
  }
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return path.posix.join(path.posix.dirname(from), specifier)
  }
  return null
}

/** src/ 中的檔案以 @/ 匯入的路徑 */
export function aliasOf (file: string): string {
  return `@/${file.slice(SRC_DIR.length)}`
}

/** 程式中 import、export from 與 import() 的路徑字串 */
export function moduleSpecifiers (ts: TypeScript, source: TS.SourceFile): TS.StringLiteral[] {
  const found: TS.StringLiteral[] = []
  const visit = (node: TS.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      found.push(node.moduleSpecifier)
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      found.push(node.arguments[0])
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

/** 檔案中的程式與其在檔案中的位置：.vue 為 <script> 與 <script setup> */
export function scriptsOf (sfc: SfcParser, file: string, text: string): { content: string, offset: number }[] {
  if (!file.endsWith('.vue')) {
    return [{ content: text, offset: 0 }]
  }
  const { descriptor } = sfc.parse(text)
  return [descriptor.script, descriptor.scriptSetup].flatMap(block => block ? [{ content: block.content, offset: block.loc.start.offset }] : [])
}

/** 匯入某個檔案的檔案 */
export interface Importer {
  file: string
  text: string
  hash: string
  /** 指向該檔案的匯入路徑 */
  specifiers: string[]
}

/** src/ 中匯入 page 的 .vue 與 .ts，依路徑的順序 */
export async function readImporters ({ sfc, ts, root }: ImportTools, page: string, paths: readonly string[]): Promise<Importer[]> {
  const candidates = paths.filter(file => file !== page && file.startsWith(SRC_DIR) && /\.(?:vue|ts)$/.test(file))
  const found: Importer[] = []
  for (const file of candidates) {
    const content = await readProjectFile(root, file)
    if (content === null) {
      continue
    }
    const specifiers = scriptsOf(sfc, file, content.text)
      .flatMap(script => moduleSpecifiers(ts, ts.createSourceFile('file.ts', script.content, ts.ScriptTarget.Latest, true)))
      .map(literal => literal.text)
      .filter(specifier => resolveImport(file, specifier) === page)
    if (specifiers.length > 0) {
      found.push({ file, text: content.text, hash: content.hash, specifiers })
    }
  }
  return found
}

/** 檔案中指向 from 的匯入路徑改為 to 的 @/ 路徑。to 須在 src/ 中 */
export function retargetImports ({ sfc, ts }: Omit<ImportTools, 'root'>, file: string, text: string, from: string, to: string): string {
  const edits = scriptsOf(sfc, file, text).flatMap(script => {
    const source = ts.createSourceFile('file.ts', script.content, ts.ScriptTarget.Latest, true)
    return moduleSpecifiers(ts, source)
      .filter(literal => resolveImport(file, literal.text) === from)
      .map(literal => ({ start: script.offset + literal.getStart(source), end: script.offset + literal.end }))
  })
  return edits.toSorted((a, b) => b.start - a.start)
    .reduce((current, edit) => `${current.slice(0, edit.start)}'${aliasOf(to)}'${current.slice(edit.end)}`, text)
}
