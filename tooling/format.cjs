const fs = require('node:fs')
const path = require('node:path')
const prettier = require('prettier/standalone')
const parser = require('prettier/parser-babel')
const root = path.resolve(__dirname, '..')
for (const dir of [
  '.',
  'bridge',
  'engine',
  'rules',
  'services',
  'settings',
  'views',
  'state',
  'tooling',
  '.github/ci',
]) {
  if (!fs.existsSync(path.join(root, dir))) continue
  for (const file of fs.readdirSync(path.join(root, dir))) {
    if (!/\.(jsx|cjs)$/.test(file)) continue
    const name = path.join(root, dir, file)
    if (file.endsWith('.cjs') && fs.existsSync(name.replace(/\.cjs$/, '.jsx'))) continue
    const source = fs.readFileSync(name, 'utf8')
    const formatted = prettier.format(source, {
      plugins: [parser],
      parser: 'babel',
      singleQuote: true,
      semi: false,
      printWidth: 100,
      trailingComma: 'es5',
    })
    if (formatted !== source) {
      if (process.argv.includes('--write')) fs.writeFileSync(name, formatted)
      else {
        console.error('Needs formatting', path.relative(root, name))
        process.exitCode = 1
      }
    }
  }
}
