import path from 'path'
import { build } from 'vite'
import type { Plugin, ResolvedConfig } from 'vite'

const ENTRY = 'src/early.ts'

// Puts src/early.ts at the <!-- early-script --> mark in index.html. In a build
// it's bundled into an inline script, so it runs before anything is downloaded.
// The dev server loads it like any other module.
export const earlyScript = (): Plugin => {
  let config: ResolvedConfig
  return {
    name: 'early-script',
    configResolved(resolved) {
      config = resolved
    },
    async transformIndexHtml(html) {
      const place = (tag: string) => {
        if (!html.includes('<!-- early-script -->'))
          throw new Error('early-script: index.html has no <!-- early-script --> mark')
        return html.replace('<!-- early-script -->', () => tag)
      }
      if (config.command === 'serve')
        return place(`<script type="module" src="/${ENTRY}"></script>`)

      const result = await build({
        configFile: false,
        root: config.root,
        mode: config.mode,
        logLevel: 'warn',
        resolve: { alias: { src: path.resolve(config.root, 'src') } },
        build: {
          write: false,
          copyPublicDir: false,
          lib: { entry: path.resolve(config.root, ENTRY), formats: ['iife'], name: 'early' },
        },
      })
      const [output] = Array.isArray(result) ? result : [result]
      if (!('output' in output) || output.output.length !== 1)
        throw new Error('early-script: expected one file')
      const { code } = output.output[0] as { code: string }
      // Either would end or hide the inline script.
      if (/<\/script|<!--/i.test(code))
        throw new Error('early-script: the bundle has </script or <!-- in it')
      return place(`<script>${code.trim()}</script>`)
    },
  }
}
