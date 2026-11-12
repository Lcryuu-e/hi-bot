import { defineConfig } from 'tsdown'

/**
 * Bundle only this package's own sources. Workspace packages resolve through
 * the profile's runtime resolution at load time, and inlining them would drag
 * their TypeScript-decorated sources into a plain-JavaScript bundle.
 */
export default defineConfig([
  {
    entry: ['lib/types/index.js'],
    outDir: 'lib',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: false,
    clean: false,
    external: [/^@deepseek-ai\//, /^@ea\//, 'zod'],
  },
])
