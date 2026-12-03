// vue-build/src/pages/index.vue：<script setup> 中 definePage 的 redirect 的讀取與修改
import type { HomeRedirectModel } from '../shared/homeRedirect.ts'
import type { SfcParser } from './childListEdits.ts'
import type { Edit } from './scriptEdits.ts'
import type { TypeScript } from './vueBuild.ts'
import type TS from 'typescript'
import { literalText } from '../shared/schema.ts'
import { lineRemoval } from './childListEdits.ts'
import { SchemaEditError } from './schema/schemaEdits.ts'
import { applyEdits, callsOf, firstItemEdit, indentAt } from './scriptEdits.ts'

// 加入 definePage 時一併寫入的註解
const REDIRECT_COMMENT = '// redirect 須寫於 definePage()，寫於 <route> 時無效'

interface HomeScript {
  source: TS.SourceFile
  /** <script setup> 的內容在檔案中的位置 */
  offset: number
  call: TS.CallExpression | null
  /** definePage 的物件中的 redirect。沒有時為 null */
  redirect: TS.PropertyAssignment | null
}

type HomeParse = { model: HomeRedirectModel, script: HomeScript | null }

function propertyNameOf (ts: TypeScript, name: TS.PropertyName): string | null {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null
}

function readHome (sfc: SfcParser, ts: TypeScript, text: string): HomeParse {
  const none: HomeRedirectModel = { redirect: { kind: 'value', value: null } }
  const setup = sfc.parse(text).descriptor.scriptSetup
  if (!setup) {
    return { model: none, script: null }
  }
  const source = ts.createSourceFile('index.ts', setup.content, ts.ScriptTarget.Latest, true)
  const script: HomeScript = { source, offset: setup.loc.start.offset, call: null, redirect: null }
  const calls = callsOf(ts, source, 'definePage')
  const code = (nodes: readonly TS.Node[]): HomeParse => ({ model: { redirect: { kind: 'code', text: nodes.map(node => node.getText(source)).join('\n') } }, script })
  if (calls.length === 0) {
    return { model: none, script }
  }
  const [call] = calls
  const [options] = call!.arguments
  if (calls.length > 1 || call!.arguments.length !== 1 || !options || !ts.isObjectLiteralExpression(options)) {
    return code(calls)
  }
  script.call = call!
  const property = options.properties.find(item => item.name !== undefined && propertyNameOf(ts, item.name) === 'redirect')
  if (!property) {
    return { model: none, script }
  }
  if (!ts.isPropertyAssignment(property) || !(ts.isStringLiteral(property.initializer) || ts.isNoSubstitutionTemplateLiteral(property.initializer))) {
    return code([property])
  }
  script.redirect = property
  return { model: { redirect: { kind: 'value', value: property.initializer.text } }, script }
}

/** index.vue 的轉址。沒有 <script setup> 或 definePage 時為不轉址 */
export function parseHomeRedirect (sfc: SfcParser, ts: TypeScript, text: string): HomeRedirectModel {
  return readHome(sfc, ts, text).model
}

// 加上 definePage：在最後一個匯入之後，沒有匯入時在第一個敘述之前
function addDefinePage (ts: TypeScript, source: TS.SourceFile, url: string): Edit {
  const statements = source.statements
  const first = statements[0]
  const indent = first ? indentAt(source.text, first.getStart(source)) : '  '
  const lines = `${REDIRECT_COMMENT}\n${indent}definePage({ redirect: ${literalText(url)} })`
  const last = statements.findLast(statement => ts.isImportDeclaration(statement))
  if (last) {
    return { start: last.end, end: last.end, insert: `\n\n${indent}${lines}` }
  }
  if (first) {
    return { start: first.getStart(source), end: first.getStart(source), insert: `${lines}\n\n${indent}` }
  }
  return { start: 0, end: source.text.length, insert: `\n${indent}${lines}\n` }
}

// 刪除 definePage 的敘述。緊接在之前的註解提到 redirect 時一併刪除
function removeDefinePage (ts: TypeScript, source: TS.SourceFile, call: TS.CallExpression): Edit {
  const statement = ts.isExpressionStatement(call.parent) ? call.parent : call
  const comments = ts.getLeadingCommentRanges(source.text, statement.getFullStart()) ?? []
  const mentioned = comments.some(range => source.text.slice(range.pos, range.end).includes('redirect'))
  const start = mentioned ? comments[0]!.pos : statement.getStart(source)
  const removal = lineRemoval(source.text, start, statement.end, true)
  return { start: removal.offset, end: removal.offset + removal.remove, insert: '' }
}

// 刪除物件中的 redirect 一項與其逗號
function removeProperty (source: TS.SourceFile, options: TS.ObjectLiteralExpression, property: TS.PropertyAssignment): Edit {
  const index = options.properties.indexOf(property)
  const next = options.properties[index + 1]
  if (next) {
    return { start: property.getStart(source), end: next.getStart(source), insert: '' }
  }
  return { start: options.properties[index - 1]!.end, end: property.end, insert: '' }
}

// <script setup> 中的修改。不須修改時為 null
function scriptEdit (ts: TypeScript, script: HomeScript, url: string | null): Edit | null {
  const { source, call, redirect } = script
  const options = call?.arguments[0] as TS.ObjectLiteralExpression | undefined
  if (url !== null) {
    if (redirect) {
      return { start: redirect.initializer.getStart(source), end: redirect.initializer.end, insert: literalText(url) }
    }
    return options ? firstItemEdit(source.text, options, source, `redirect: ${literalText(url)}`) : addDefinePage(ts, source, url)
  }
  if (!redirect) {
    return null
  }
  return options!.properties.length === 1 ? removeDefinePage(ts, source, call!) : removeProperty(source, options!, redirect)
}

/** 改為轉址至 url，null 為不轉址。definePage 以程式碼寫成時拋出錯誤 */
export function setHomeRedirect (sfc: SfcParser, ts: TypeScript, text: string, url: string | null): string {
  const { model, script } = readHome(sfc, ts, text)
  if (model.redirect?.kind === 'code') {
    throw new SchemaEditError('index.vue 的 definePage 以程式碼寫成，請以其他編輯器修改。')
  }
  if (script === null) {
    if (url === null) {
      return text
    }
    const block = `<script lang="ts" setup>\n  ${REDIRECT_COMMENT}\n  definePage({ redirect: ${literalText(url)} })\n</script>\n\n`
    const template = /^<template/m.exec(text)
    return template ? text.slice(0, template.index) + block + text.slice(template.index) : `${text.trimEnd()}\n\n${block.trimEnd()}\n`
  }
  const edit = scriptEdit(ts, script, url)
  if (edit === null) {
    return text
  }
  const next = applyEdits(text, [{ ...edit, start: edit.start + script.offset, end: edit.end + script.offset }])
  // definePage 刪除後 <script setup> 沒有內容時，刪除整段
  return next.replace(/^<script [^>]*setup[^>]*>\s*<\/script>\n+/m, '')
}
