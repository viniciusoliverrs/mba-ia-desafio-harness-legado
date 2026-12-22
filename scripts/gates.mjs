#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')

const onlyArg = process.argv.find((a) => a.startsWith('--only='))
const onlySet = onlyArg
  ? new Set(
      onlyArg
        .slice('--only='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    )
  : null

function shouldRun(...ids) {
  if (!onlySet) return true
  return ids.some((id) => onlySet.has(id))
}

function toRel(filePath) {
  const abs = path.isAbsolute(filePath) ? filePath : path.resolve(REPO_ROOT, filePath)
  return path.relative(REPO_ROOT, abs).split(path.sep).join('/')
}

function run(cmd, args, options = {}) {
  return spawnSync(cmd, args, {
    cwd: options.cwd || REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
  })
}

const violations = new Set()
function addViolation(id, target) {
  if (onlySet && !onlySet.has(id)) return
  violations.add(`${id} ${target}`)
}

// G1: TypeScript (api/ e web/)
function checkG1() {
  for (const pkg of ['api', 'web']) {
    const pkgDir = path.join(REPO_ROOT, pkg)
    const tscBin = path.join(pkgDir, 'node_modules', '.bin', 'tsc')
    const res = run(tscBin, ['-p', 'tsconfig.json', '--noEmit', '--pretty', 'false'], { cwd: pkgDir })
    if (res.status !== 0) {
      const output = `${res.stdout || ''}\n${res.stderr || ''}`
      const regex = /^([^\s(]+)\(\d+,\d+\):\s+error\s+TS\d+:/gm
      let matched = false
      let m
      while ((m = regex.exec(output)) !== null) {
        matched = true
        const relFile = toRel(path.join(pkgDir, m[1]))
        addViolation('G1', relFile)
      }
      if (!matched) {
        addViolation('G1', `${pkg}/tsconfig.json`)
      }
    }
  }
}

// G2 & G5: ESLint (api/src e web/src)
function checkG2AndG5() {
  const eslintBin = path.join(REPO_ROOT, 'node_modules', '.bin', 'eslint')
  const res = run(eslintBin, ['--format', 'json', '--max-warnings', '0', 'api/src', 'web/src'])
  const raw = (res.stdout || '').trim()
  if (raw) {
    try {
      const results = JSON.parse(raw)
      for (const fileResult of results) {
        const relFile = toRel(fileResult.filePath)
        for (const msg of fileResult.messages || []) {
          if (msg.ruleId === 'no-restricted-syntax') {
            addViolation('G5', relFile)
          } else {
            addViolation('G2', relFile)
          }
        }
      }
      return
    } catch {
      // fallback abaixo
    }
  }
  if (res.status !== 0) {
    addViolation('G2', 'eslint.config.mjs')
  }
}

// G3: Testes unitarios da API (api/src/**/*.test.ts)
function checkG3() {
  const apiDir = path.join(REPO_ROOT, 'api')
  const vitestBin = path.join(apiDir, 'node_modules', '.bin', 'vitest')
  const tmpReport = path.join(os.tmpdir(), `balcao-vitest-${process.pid}-${Date.now()}.json`)
  const res = run(vitestBin, ['run', '--reporter=json', `--outputFile=${tmpReport}`], { cwd: apiDir })
  let parsed = null
  if (fs.existsSync(tmpReport)) {
    try {
      parsed = JSON.parse(fs.readFileSync(tmpReport, 'utf8'))
    } catch {
      parsed = null
    } finally {
      fs.rmSync(tmpReport, { force: true })
    }
  } else {
    const raw = (res.stdout || '').trim()
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start !== -1 && end !== -1) {
      try {
        parsed = JSON.parse(raw.slice(start, end + 1))
      } catch {
        parsed = null
      }
    }
  }
  if (parsed && Array.isArray(parsed.testResults)) {
    for (const tr of parsed.testResults) {
      if (tr.status === 'failed') {
        addViolation('G3', toRel(tr.name))
      }
    }
    if (res.status !== 0 && parsed.success === false && !parsed.testResults.some((t) => t.status === 'failed')) {
      addViolation('G3', 'api/src')
    }
    return
  }
  if (res.status !== 0) {
    addViolation('G3', 'api/src')
  }
}

// G4, G6, G7, G8, G9, G11: dependency-cruiser
function checkDepCruise() {
  const depcruiseBin = path.join(REPO_ROOT, 'node_modules', '.bin', 'depcruise')
  const res = run(depcruiseBin, ['--config', '.dependency-cruiser.cjs', '--output-type', 'json', 'api/src', 'web/src'])
  const raw = (res.stdout || '').trim()
  if (raw) {
    try {
      const data = JSON.parse(raw)
      const list = data?.summary?.violations || []
      for (const v of list) {
        const rule = v?.rule?.name
        if (!rule) continue
        if (v.from) addViolation(rule, toRel(v.from))
        if (rule === 'G9' && Array.isArray(v.cycle)) {
          for (const node of v.cycle) {
            const name = typeof node === 'string' ? node : node?.name
            if (name) addViolation(rule, toRel(name))
          }
        }
      }
      return
    } catch {
      // fallback abaixo
    }
  }
  if (res.status !== 0) {
    addViolation('G4', '.dependency-cruiser.cjs')
  }
}

// G10: knip (arquivos, exports e dependencias sem uso em api/ e web/)
function checkG10() {
  const knipBin = path.join(REPO_ROOT, 'node_modules', '.bin', 'knip')
  const res = run(knipBin, ['--config', 'knip.json', '--reporter', 'json', '--include-entry-exports'])
  const raw = (res.stdout || '').trim()
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start !== -1 && end !== -1) {
    try {
      const data = JSON.parse(raw.slice(start, end + 1))
      for (const file of data.files || []) {
        addViolation('G10', toRel(file))
      }
      for (const issue of data.issues || []) {
        const relFile = toRel(issue.file)
        if (!relFile.startsWith('api/') && !relFile.startsWith('web/')) continue
        for (const f of issue.files || []) {
          const fname = typeof f === 'string' ? f : f?.name
          if (fname) addViolation('G10', toRel(fname))
        }
        for (const dep of issue.dependencies || []) {
          addViolation('G10', `${relFile} ${dep.name}`)
        }
        for (const dep of issue.devDependencies || []) {
          addViolation('G10', `${relFile} ${dep.name}`)
        }
        for (const dep of issue.unlisted || []) {
          addViolation('G10', `${relFile} ${dep.name}`)
        }
        const hasUnusedExports =
          (issue.exports && issue.exports.length > 0) ||
          (issue.types && issue.types.length > 0) ||
          (issue.enumMembers && Object.keys(issue.enumMembers).length > 0) ||
          (issue.duplicates && issue.duplicates.length > 0)
        if (hasUnusedExports) {
          addViolation('G10', relFile)
        }
      }
      return
    } catch {
      // fallback abaixo
    }
  }
  if (res.status !== 0) {
    addViolation('G10', 'knip.json')
  }
}

// G12: Proibe supressoes de lint/tipo em api/src e web/src
function checkG12() {
  const pattern = /eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck/
  function walk(dir) {
    if (!fs.existsSync(dir)) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8')
        if (pattern.test(content)) {
          addViolation('G12', toRel(full))
        }
      }
    }
  }
  walk(path.join(REPO_ROOT, 'api', 'src'))
  walk(path.join(REPO_ROOT, 'web', 'src'))
}

if (shouldRun('G1')) checkG1()
if (shouldRun('G2', 'G5')) checkG2AndG5()
if (shouldRun('G3')) checkG3()
if (shouldRun('G4', 'G6', 'G7', 'G8', 'G9', 'G11')) checkDepCruise()
if (shouldRun('G10')) checkG10()
if (shouldRun('G12')) checkG12()

const sorted = Array.from(violations).sort((a, b) => {
  const [ga, fa] = a.split(' ', 2)
  const [gb, fb] = b.split(' ', 2)
  const na = Number(ga.slice(1))
  const nb = Number(gb.slice(1))
  if (na !== nb) return na - nb
  return (fa || '').localeCompare(fb || '')
})

if (sorted.length > 0) {
  console.log('Violacoes encontradas:')
  for (const line of sorted) {
    console.log(line)
  }
  process.exit(1)
}

console.log('Gates OK: nenhuma violacao encontrada.')
