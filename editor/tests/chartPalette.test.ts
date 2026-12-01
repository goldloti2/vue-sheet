import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { CHART_CONFIG_FILE, readChartPalette } from '../server/chartPalette'
import { loadTypeScript } from '../server/vueBuild'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
let ts: Awaited<ReturnType<typeof loadTypeScript>>

beforeAll(async () => {
  ts = await loadTypeScript(`${repoRoot}vue-build`)
}, 30_000)

describe('readChartPalette', () => {
  it('reads the palette of the framework in its order', async () => {
    const palette = readChartPalette(ts, await readFile(`${repoRoot}${CHART_CONFIG_FILE}`, 'utf8'))

    expect(Object.keys(palette)[0]).toBe('blue')
    expect(palette.red).toMatch(/^#[\da-f]{6}$/)
  })

  it('reads only string values', () => {
    expect(readChartPalette(ts, 'const CHART_PALETTE: Record<ColorName, string> = { blue: \'#000\', red: RED, ...rest }')).toEqual({ blue: '#000' })
    expect(readChartPalette(ts, 'const OTHER = {}')).toEqual({})
  })
})
