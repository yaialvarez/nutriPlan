import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const CSP_PRODUCTION = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://*.mercadona.es https://prod-mercadona.imgix.net",
  "connect-src 'self' https://api.github.com https://gist.githubusercontent.com",
  "font-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

const htmlCspPlugin = {
  name: 'html-csp',
  apply: 'build',
  transformIndexHtml(html) {
    return html.replace(
      '</head>',
      `    <meta http-equiv="Content-Security-Policy" content="${CSP_PRODUCTION}" />\n  </head>`
    )
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), htmlCspPlugin],
  base: './', // Permite despliegue directo en GitHub Pages en cualquier subdirectorio
})
