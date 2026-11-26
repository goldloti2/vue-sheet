import type { TypeScript } from '../server/vueBuild'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { readActionNames } from '../server/tableActions'
import { loadTypeScript } from '../server/vueBuild'

const vueBuildRoot = fileURLToPath(new URL('../../vue-build', import.meta.url))

describe('readActionNames', () => {
  let ts: TypeScript

  beforeAll(async () => {
    ts = await loadTypeScript(vueBuildRoot)
  }, 30_000)

  const names = (body: string) => readActionNames(ts, `export function useOrderActions (options = {}) {\n${body}\n}\n`, 'useOrderActions')

  it('reads the actions of the templates', async () => {
    const real = await readFile(path.join(vueBuildRoot, 'template/table/use__Table__Actions.ts'), 'utf8')
    const virtual = await readFile(path.join(vueBuildRoot, 'template/table/virtual/use__Table__Actions.ts'), 'utf8')

    expect(readActionNames(ts, real, 'use__Table__Actions')).toEqual(['new', 'bulkDelete', 'edit', 'delete'])
    expect(readActionNames(ts, virtual, 'use__Table__Actions')).toEqual([])
  })

  it('reads properties, shorthand properties and methods', () => {
    expect(names('return { new: 1, goToParent, edit (row) { return row } }')).toEqual(['new', 'goToParent', 'edit'])
  })

  it('reads the last return at the top level', () => {
    expect(names('const inner = () => { return { a: 1 } }\nreturn { b: 1 } as const')).toEqual(['b'])
  })

  it('is null when the names cannot be read', () => {
    expect(names('return actions')).toBeNull()
    expect(names('return { ...shared, new: 1 }')).toBeNull()
    expect(names('')).toBeNull()
    expect(readActionNames(ts, 'export function useOther () { return {} }', 'useOrderActions')).toBeNull()
  })
})
