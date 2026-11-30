#!/usr/bin/env node
/**
 * Calcule et applique automatiquement l'incrément SemVer à partir des commits
 * Conventional Commits (`fix`, `feat`, `BREAKING CHANGE` / `!:`) depuis le dernier tag `v*`.
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BUMP_RANK = { none: 0, patch: 1, minor: 2, major: 3 }
const HEADER_RE =
  /^(?<type>[a-zA-Z]+)(?:\((?<scope>[^)]+)\))?(?<breaking>!)?:\s*(?<description>.+)$/
const BREAKING_BODY_RE = /^BREAKING[ -]CHANGE:\s*(.+)$/m
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/

/**
 * Analyse un commit brut (subject + body) selon Conventional Commits.
 * @param {{ hash?: string, subject: string, body?: string }} commit
 */
export function parseConventionalCommit(commit) {
  const subject = commit.subject.trim()
  const body = (commit.body ?? '').trim()
  const match = HEADER_RE.exec(subject)
  const breakingMatch = BREAKING_BODY_RE.exec(body)

  if (!match?.groups) {
    return {
      hash: commit.hash ?? '',
      type: null,
      scope: null,
      description: subject,
      breaking: Boolean(breakingMatch),
      breakingNote: breakingMatch?.[1]?.trim() ?? null,
      bump: breakingMatch ? 'major' : 'none',
    }
  }

  const type = match.groups.type.toLowerCase()
  const scope = match.groups.scope?.trim() ?? null
  const description = match.groups.description.trim()
  const breaking = Boolean(match.groups.breaking) || Boolean(breakingMatch)

  let bump = 'none'
  if (breaking) {
    bump = 'major'
  } else if (type === 'feat') {
    bump = 'minor'
  } else if (type === 'fix' || type === 'perf') {
    bump = 'patch'
  }

  return {
    hash: commit.hash ?? '',
    type,
    scope,
    description,
    breaking,
    breakingNote: breakingMatch?.[1]?.trim() ?? null,
    bump,
  }
}

/**
 * Retourne le niveau d'incrément le plus élevé parmi une liste de commits analysés.
 * @param {Array<ReturnType<typeof parseConventionalCommit>>} commits
 * @param {'auto' | 'none' | 'patch' | 'minor' | 'major'} [forceBump]
 */
export function computeBump(commits, forceBump = 'auto') {
  if (forceBump && forceBump !== 'auto') {
    return forceBump
  }
  let best = 'none'
  for (const commit of commits) {
    if (BUMP_RANK[commit.bump] > BUMP_RANK[best]) {
      best = commit.bump
    }
  }
  return best
}

/**
 * Incrémente une version SemVer `X.Y.Z` selon le niveau demandé.
 * @param {string} currentVersion
 * @param {'patch' | 'minor' | 'major'} bump
 */
export function bumpVersion(currentVersion, bump) {
  const match = SEMVER_RE.exec(currentVersion.trim())
  if (!match) {
    throw new Error(`Version SemVer invalide : "${currentVersion}"`)
  }
  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])

  if (bump === 'major') return `${major + 1}.0.0`
  if (bump === 'minor') return `${major}.${minor + 1}.0`
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`
  throw new Error(`Type de bump invalide : "${bump}"`)
}

/**
 * Génère les notes de release Markdown groupées par catégorie.
 * @param {string} version
 * @param {Array<ReturnType<typeof parseConventionalCommit>>} commits
 */
export function buildReleaseNotes(version, commits) {
  const breaking = commits.filter((c) => c.breaking)
  const feats = commits.filter((c) => !c.breaking && c.type === 'feat')
  const fixes = commits.filter((c) => !c.breaking && (c.type === 'fix' || c.type === 'perf'))
  const others = commits.filter(
    (c) => !c.breaking && c.type !== 'feat' && c.type !== 'fix' && c.type !== 'perf',
  )

  const formatLine = (c) => {
    const scopePrefix = c.scope ? `**${c.scope}** : ` : ''
    const shortHash = c.hash ? ` (${c.hash.slice(0, 7)})` : ''
    return `- ${scopePrefix}${c.description}${shortHash}`
  }

  const sections = [`## v${version}`]
  if (breaking.length > 0) {
    sections.push(
      '',
      '### Changements incompatibles (Breaking Changes)',
      ...breaking.map(formatLine),
    )
  }
  if (feats.length > 0) {
    sections.push('', '### Nouvelles fonctionnalités', ...feats.map(formatLine))
  }
  if (fixes.length > 0) {
    sections.push('', '### Correctifs', ...fixes.map(formatLine))
  }
  if (others.length > 0) {
    sections.push('', '### Autres changements', ...others.map(formatLine))
  }
  if (commits.length === 0) {
    sections.push('', '_Release déclenchée manuellement._')
  }
  return `${sections.join('\n')}\n`
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

function getLastTag(cwd) {
  try {
    return git(['describe', '--tags', '--abbrev=0', '--match', 'v*.*.*'], cwd)
  } catch {
    return null
  }
}

function getCommitsSince(tag, cwd) {
  const range = tag ? `${tag}..HEAD` : 'HEAD'
  const raw = git(['log', range, '--format=%H%x1f%s%x1f%b%x1e'], cwd)
  if (!raw) return []

  return raw
    .split('\x1e')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [hash = '', subject = '', body = ''] = entry.split('\x1f')
      return { hash: hash.trim(), subject: subject.trim(), body: body.trim() }
    })
    .filter((c) => !c.subject.startsWith('chore(release):'))
}

function writeGithubOutput(values) {
  const outputPath = process.env.GITHUB_OUTPUT
  if (!outputPath) return
  const lines = Object.entries(values).map(([k, v]) => `${k}=${v}`)
  appendFileSync(outputPath, `${lines.join('\n')}\n`, 'utf8')
}

function updateJsonVersion(filePath, nextVersion, isLockfile = false) {
  const data = JSON.parse(readFileSync(filePath, 'utf8'))
  data.version = nextVersion
  if (isLockfile && data.packages && typeof data.packages[''] === 'object') {
    data.packages[''].version = nextVersion
  }
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

function main() {
  const dryRun = process.argv.includes('--dry-run')
  const root = resolve(fileURLToPath(import.meta.url), '../..')
  const pkgPath = join(root, 'package.json')
  const lockPath = join(root, 'package-lock.json')

  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const currentVersion = pkg.version
  const lastTag = getLastTag(root)
  const rawCommits = getCommitsSince(lastTag, root)
  const parsedCommits = rawCommits.map(parseConventionalCommit)

  const forceBump = process.env.FORCE_BUMP || 'auto'
  const bump = computeBump(parsedCommits, forceBump)

  if (bump === 'none') {
    console.log(
      `Aucun commit fix, feat ou breaking change depuis ${lastTag ?? 'le début'} — pas de nouvelle release.`,
    )
    writeGithubOutput({ released: 'false' })
    return
  }

  const nextVersion = bumpVersion(currentVersion, bump)
  const tag = `v${nextVersion}`
  const notes = buildReleaseNotes(nextVersion, parsedCommits)

  console.log(`Version actuelle : ${currentVersion}`)
  console.log(`Dernier tag      : ${lastTag ?? '(aucun)'}`)
  console.log(`Commits analysés : ${parsedCommits.length}`)
  console.log(`Incrément        : ${bump}`)
  console.log(`Nouvelle version : ${nextVersion} (${tag})`)

  if (dryRun) {
    console.log('\n--- Notes de release (dry-run) ---\n' + notes)
    return
  }

  updateJsonVersion(pkgPath, nextVersion, false)
  if (existsSync(lockPath)) {
    updateJsonVersion(lockPath, nextVersion, true)
  }

  const notesFile = join(tmpdir(), `release-notes-${tag}.md`)
  writeFileSync(notesFile, notes, 'utf8')

  writeGithubOutput({
    released: 'true',
    version: nextVersion,
    tag,
    notes_file: notesFile,
  })
}

const isCli =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isCli) {
  main()
}
