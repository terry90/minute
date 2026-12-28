import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { readFileSync, writeFileSync } from 'node:fs'

const policy = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'font-src data:',
  'img-src data: blob:',
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

export default defineConfig({
  base: './',
  plugins: [
    react(),
    viteSingleFile(),
    {
      name: 'offline',
      apply: 'build',
      transformIndexHtml(html) {
        return html.replace(
          '<head>',
          '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">',
        )
      },
      closeBundle() {
        const path = 'dist/index.html'
        const licenses =
          readFileSync('dist/.vite/license.md', 'utf8') +
          '\nManrope\n' +
          readFileSync('node_modules/@fontsource-variable/manrope/LICENSE', 'utf8')
        const safe = licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
        const page = readFileSync(path, 'utf8')
        const end = page.lastIndexOf('</body>')
        if (end < 0) throw new Error('Missing document body')
        const notice = '<pre hidden id="licenses">' + safe + '</pre>'
        writeFileSync(path, page.slice(0, end) + notice + page.slice(end))
      },
    },
  ],
  build: { target: 'safari17', cssTarget: 'safari17', reportCompressedSize: false, license: true },
})
