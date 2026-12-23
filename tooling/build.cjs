const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const views = path.resolve(__dirname, '../views')
for (const name of fs.readdirSync(views).filter((f) => f.endsWith('.jsx'))) {
  const source = fs.readFileSync(path.join(views, name), 'utf8')
  const result = ts.transpileModule(source, {
    fileName: name,
    reportDiagnostics: true,
    compilerOptions: {
      allowJs: true,
      jsx: ts.JsxEmit.React,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      newLine: ts.NewLineKind.LineFeed,
    },
  })
  if (result.diagnostics.length)
    throw Error(result.diagnostics.map((d) => d.messageText).join('\n'))
  fs.writeFileSync(path.join(views, name.replace(/\.jsx$/, '.cjs')), result.outputText)
}
