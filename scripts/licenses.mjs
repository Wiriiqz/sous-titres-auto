import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { parse } from 'yaml'
import assert from 'node:assert/strict'

const mpl = new Set(['cssparser', 'cssparser-macros', 'dtoa-short', 'selectors', 'option-ext'])
const permissive = new Set([
  'MIT','MIT-0','Apache-2.0','BSD-2-Clause','BSD-3-Clause','0BSD','ISC','Zlib',
  'Unicode-3.0','CDLA-Permissive-2.0','Unlicense','CC0-1.0','BSL-1.0'
])

function allowed(name, expression) {
  // Sous-ensemble SPDX strict. Une branche OR permissive suffit, toutes les
  // obligations AND s'appliquent. Les crates liées statiquement ne peuvent
  // pas se prévaloir de l'exception de liaison dynamique LGPL.
  if (typeof expression !== 'string' || /\bA?GPL\b/i.test(expression)) return false
  const tokens = expression.replaceAll('/', ' OR ').replace(/([()])/g, ' $1 ').trim().split(/\s+/)
  let i = 0
  function atom() {
    const id = tokens[i++]
    if (id === '(') {
      const result = or()
      if (tokens[i++] !== ')') throw Error()
      return result
    }
    if (!id || !/^[a-z0-9.-]+$/i.test(id) || ['OR','AND','WITH'].includes(id)) throw Error()
    if (tokens[i] === 'WITH') {
      i++
      if (tokens[i++] !== 'LLVM-exception' || id !== 'Apache-2.0') throw Error()
    }
    return permissive.has(id) || (id === 'MPL-2.0' && mpl.has(name))
  }
  function and() {
    let ok = atom()
    while (tokens[i] === 'AND') { i++; ok = atom() && ok }
    return ok
  }
  function or() {
    let ok = and()
    while (tokens[i] === 'OR') { i++; ok = and() || ok }
    return ok
  }
  try { return or() && i === tokens.length } catch { return false }
}

for (const id of ['GPL-3.0-only','AGPL-3.0-or-later','MIT AND GPL-2.0','MIT OR GPL-3.0-only','LGPL-2.1-only','MPL-2.0','']) {
  assert.equal(allowed('autre', id), false)
}
assert(allowed('r-efi', 'MIT OR Apache-2.0 OR LGPL-2.1-or-later'))

const rows = []
function record(kind, name, version, license) {
  const valid = allowed(kind === 'cargo' ? name : '', license)
  const source = kind === 'cargo'
    ? 'https://crates.io/api/v1/crates/' + name + '/' + version + '/download'
    : 'https://www.npmjs.com/package/' + name + '/v/' + version
  rows.push({kind, name, version, license: license || 'Inconnue', source})
  if (!valid) {
    console.error('Licence interdite ou inconnue', kind, name, version, license)
    process.exitCode = 1
  }
}

const meta = JSON.parse(execFileSync('cargo', ['metadata','--locked','--format-version','1',
  '--manifest-path','apps/desktop/src-tauri/Cargo.toml'], {maxBuffer: 64 * 1024 * 1024}))
for (const p of meta.packages) {
  if (meta.workspace_members.includes(p.id)) continue
  record('cargo', p.name, p.version, p.license)
}

// Le verrou comprend aussi les modules optionnels des autres plateformes.
// La consultation du registre appartient uniquement à l'outil de développement.
const lock = parse(readFileSync('pnpm-lock.yaml','utf8'))
const queue = Object.keys(lock.packages)
async function worker() {
  while (queue.length) {
    const key = queue.pop()
    const pos = key.lastIndexOf('@')
    const name = key.slice(0,pos), version = key.slice(pos+1)
    const file = 'node_modules/.pnpm/' + key.replace('/', '+') + '/node_modules/' + name + '/package.json'
    let data
    if (existsSync(file)) data = JSON.parse(readFileSync(file, 'utf8'))
    else {
      const res = await fetch('https://registry.npmjs.org/' + encodeURIComponent(name) + '/' + encodeURIComponent(version),
        {signal: AbortSignal.timeout(30000)})
      if (!res.ok) throw Error('Métadonnées npm inaccessibles pour ' + key)
      data = await res.json()
      assert.equal(data.dist.integrity, lock.packages[key].resolution.integrity)
    }
    assert.equal(data.name, name)
    assert.equal(data.version, version)
    record('npm', name, version, data.license)
  }
}
await Promise.all(Array.from({length: 5}, worker))
rows.sort((a,b) => Buffer.compare(Buffer.from(JSON.stringify(a)),Buffer.from(JSON.stringify(b))))
for (const row of rows) console.log(row.kind, row.name, row.version, row.license)
const path = 'apps/desktop/src/licenses.json'
const result = JSON.stringify(rows, null, 2) + '\n'
if (process.argv.includes('--write') && !process.exitCode) writeFileSync(path,result)
else if (!existsSync(path) || readFileSync(path,'utf8').replaceAll('\r','') !== result) {
  console.error('Inventaire à régénérer avec node scripts/licenses.mjs --write')
  process.exitCode = 1
}
