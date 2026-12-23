/**
 * Host half of the 全局人设 bundle.
 *
 * - Serves GET/POST /dsh-preset-persona for the editor on the plugin's page.
 * - Reads every Agent preset dynamically from the agentPresets service.
 * - Injects the editable persona only into presets whose switch is ON.
 *   Every preset defaults to OFF (fresh install has no settings file).
 * - Mirrors the preset persona's complete-prompt mode and clears its suffix
 *   when the preset declares a dsh-persona row, so the global persona replaces
 *   the whole persona rather than only its prefix.
 * - Switching OFF disposes the Agent-scope overrides, revealing the preset's
 *   original persona again.
 */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const name = 'dsh-preset-persona'

const ROUTE = '/dsh-preset-persona'
const DSH_HOME = process.env.DSH_HOME !== undefined && process.env.DSH_HOME.trim() !== ''
  ? process.env.DSH_HOME
  : join(homedir(), '.dsh')
const DATA_DIR = join(DSH_HOME, 'dsh-preset-persona')
const DEFAULT_FILE = join(DATA_DIR, 'persona.md')
const DEFAULT_SETTINGS = join(DATA_DIR, 'toggles.json')
const MAX_BYTES = 512 * 1024
const PREFIX_SECTION = 'deployment:persona-prefix'
const SUFFIX_SECTION = 'deployment:persona-suffix'

class BodyTooLargeError extends Error {}

function send(res, status, value) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(value))
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BYTES) throw new BodyTooLargeError('too-large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function stringSet(value) {
  return new Set(Array.isArray(value) ? value.filter(item => typeof item === 'string') : [])
}

function atomicWrite(target, content) {
  const directory = dirname(target)
  mkdirSync(directory, { recursive: true })
  const temporary = `${target}.${process.pid}.${Date.now()}.tmp`
  try {
    writeFileSync(temporary, content, { encoding: 'utf8', mode: 0o600 })
    renameSync(temporary, target)
  } catch (error) {
    try { rmSync(temporary, { force: true }) } catch {}
    throw error
  }
}

/** New format: { enabled: [...] }. Anything not listed is OFF; a fresh install has no file. */
function loadSettings(file) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (Array.isArray(data.enabled)) return stringSet(data.enabled)
  } catch {}
  return new Set()
}

function saveEnabled(file, enabled) {
  atomicWrite(file, JSON.stringify({ enabled: [...enabled].sort() }, null, 2) + '\n')
}

function stripQuotes(value) {
  return value.replace(/^['"]|['"]$/g, '')
}

/**
 * Inspect the YAML declaration of one preset for its effective persona row.
 *
 * Returns `undefined` when the declaration cannot decide the row's activity or
 * complete mode (for example a `disabled: !!js ...` or `complete: !!js ...`
 * expression). Callers must then skip injection instead of guessing, because
 * guessing either loses a complete-mode preset's prompt suppression or
 * suppresses an ordinary preset's prompt.
 *
 * @param {unknown} content - the YAML returned by `agentPresets.readDocument`.
 * @returns {{ complete: boolean, hasPersona: boolean } | undefined}
 */
export function analyzePresetPersona(content) {
  const lines = String(content ?? '').split('\n')
  let complete = false
  let hasPersona = false
  for (let index = 0; index < lines.length; index += 1) {
    const start = lines[index].match(/^(\s*)-\s+([A-Za-z0-9_-]+):\s*(.*?)\s*$/)
    if (start === null) continue
    const baseIndent = start[1].length
    let end = index + 1
    while (end < lines.length) {
      const line = lines[end]
      if (line.trim() === '') { end += 1; continue }
      const indent = line.length - line.trimStart().length
      if (indent <= baseIndent) break
      end += 1
    }
    // Row-level fields sit at the smallest indentation below the item marker.
    let fieldIndent = Number.POSITIVE_INFINITY
    for (let i = index + 1; i < end; i += 1) {
      const line = lines[i]
      if (line.trim() === '') continue
      const indent = line.length - line.trimStart().length
      if (indent > baseIndent && indent < fieldIndent) fieldIndent = indent
    }
    if (!Number.isFinite(fieldIndent)) fieldIndent = baseIndent + 2
    const fields = { [start[2]]: stripQuotes(start[3]) }
    for (let i = index + 1; i < end; i += 1) {
      const line = lines[i]
      if (line.trim() === '') continue
      const indent = line.length - line.trimStart().length
      if (indent !== fieldIndent) continue
      const field = line.trim().match(/^([A-Za-z0-9_-]+):\s*(.*?)\s*$/)
      if (field !== null) fields[field[1]] = stripQuotes(field[2])
    }
    const id = fields.id
    const pluginName = fields.name
    const isPersonaPlugin = pluginName !== undefined
      ? /^(?:@[^/\s]+\/)?dsh-persona$/u.test(pluginName)
      : id === 'persona'
    if (!isPersonaPlugin) continue
    const disabled = fields.disabled
    if (disabled !== undefined && disabled !== 'false') {
      if (disabled === 'true') continue
      // A JS expression, an empty value, or an unknown form: activity is undecidable.
      return undefined
    }
    let rowComplete = false
    for (let i = index + 1; i < end; i += 1) {
      const line = lines[i]
      if (line.trim() === '') continue
      const indent = line.length - line.trimStart().length
      if (indent <= fieldIndent) continue
      const match = line.trim().match(/^complete:\s*(.*?)\s*$/)
      if (match === null) continue
      const value = stripQuotes(match[1])
      if (value === 'true') { rowComplete = true; break }
      if (value === 'false' || value === '') { rowComplete = false; break }
      return undefined
    }
    // The last active persona row wins within this scope.
    complete = rowComplete
    hasPersona = true
  }
  return { complete, hasPersona }
}

export function apply(ctx, config = {}) {
  const file = typeof config.file === 'string' && config.file.trim() !== '' ? config.file : DEFAULT_FILE
  const settingsFile = typeof config.settingsFile === 'string' && config.settingsFile.trim() !== ''
    ? config.settingsFile
    : DEFAULT_SETTINGS
  let enabled = loadSettings(settingsFile)
  const agents = new Map()
  let disposed = false
  let personaReadWarned = false

  const presetsService = () => ctx.get('agentPresets')
  const isInjected = presetId => enabled.has(presetId)

  const readPersona = () => {
    try {
      const text = readFileSync(file, 'utf8')
      personaReadWarned = false
      return text
    } catch (error) {
      if (error?.code !== 'ENOENT' && !personaReadWarned) {
        personaReadWarned = true
        ctx.logger?.warn?.(`dsh-preset-persona: could not read persona file: ${String(error)}`)
      }
      return ''
    }
  }

  function disposeSections(record) {
    const disposers = record.sections
    record.sections = []
    for (const dispose of disposers) {
      try { dispose() } catch {}
    }
  }

  async function readPersonaDeclaration(presetId) {
    const service = presetsService()
    if (typeof service?.readDocument !== 'function') {
      ctx.logger?.warn?.(`dsh-preset-persona: agentPresets.readDocument is unavailable; skipping preset "${presetId}"`)
      return undefined
    }
    try {
      const document = await service.readDocument(presetId)
      const result = analyzePresetPersona(document?.content)
      if (result === undefined) {
        ctx.logger?.warn?.(`dsh-preset-persona: cannot determine complete persona mode for preset "${presetId}"; skipping injection`)
      }
      return result
    } catch (error) {
      ctx.logger?.warn?.(`dsh-preset-persona: could not read preset "${presetId}": ${String(error)}`)
      return undefined
    }
  }

  function registerSections(record) {
    const prompt = record.agent.ctx.get('systemPrompt')
    if (prompt === undefined) {
      ctx.logger?.warn?.(`dsh-preset-persona: systemPrompt is unavailable for preset "${record.presetId}"; skipping injection`)
      return
    }
    const disposers = []
    try {
      disposers.push(prompt.section({
        name: PREFIX_SECTION,
        order: prompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
        text: () => readPersona(),
        complete: record.complete,
      }))
      if (record.hasPersona) {
        disposers.push(prompt.section({
          name: SUFFIX_SECTION,
          order: prompt.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX'),
          text: '',
        }))
      }
    } catch (error) {
      for (const dispose of disposers) {
        try { dispose() } catch {}
      }
      ctx.logger?.warn?.(`dsh-preset-persona: could not inject preset "${record.presetId}": ${String(error)}`)
      return
    }
    record.sections = disposers
  }

  function syncRecord(record) {
    if (disposed) return
    const injected = isInjected(record.presetId)
    if (!injected) {
      if (record.sections.length > 0) disposeSections(record)
      return
    }
    if (record.complete === undefined) return
    if (record.sections.length > 0) return
    registerSections(record)
  }

  async function reconcile(record) {
    const version = ++record.version
    if (!isInjected(record.presetId)) {
      record.complete = undefined
      record.hasPersona = false
      if (record.sections.length > 0) disposeSections(record)
      return
    }
    const info = await readPersonaDeclaration(record.presetId)
    const registry = ctx.get('agents')
    if (disposed
      || agents.get(record.agent.id) !== record
      || record.version !== version
      || (registry !== undefined && registry?.get?.(record.agent.id) !== record.agent)) return
    const changed = record.complete !== info?.complete
      || record.hasPersona !== (info?.hasPersona ?? false)
    record.complete = info?.complete
    record.hasPersona = info?.hasPersona ?? false
    if (changed) disposeSections(record)
    syncRecord(record)
  }

  async function attachAgent(agent, presetHint) {
    if (disposed || agent === undefined || agent === null || agents.has(agent.id)) return
    try {
      const service = presetsService()
      const presetId = (typeof presetHint === 'string' && presetHint !== '' ? presetHint : undefined)
        ?? service?.composedPreset?.(agent.ctx)
        ?? service?.presetForSession?.(agent.session)
        ?? undefined
      if (typeof presetId !== 'string' || presetId === '') return
      const record = {
        agent,
        presetId,
        complete: undefined,
        hasPersona: false,
        sections: [],
        version: 0,
        detach: undefined,
      }
      record.detach = agent.ctx.effect(() => () => {
        if (agents.get(agent.id) === record) agents.delete(agent.id)
        disposeSections(record)
      }, 'dsh-preset-persona: agent tracking')
      agents.set(agent.id, record)
      await reconcile(record)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-preset-persona: could not attach agent: ${String(error)}`)
    }
  }

  async function updatePreset(record, presetId) {
    if (disposed || record.presetId === presetId) return
    record.presetId = presetId
    record.complete = undefined
    record.hasPersona = false
    record.version += 1
    disposeSections(record)
    await reconcile(record)
  }

  async function reconcileUnknown() {
    const records = [...agents.values()]
      .filter(record => isInjected(record.presetId) && record.complete === undefined)
    await Promise.all(records.map(record => reconcile(record)))
  }

  function syncAll() {
    for (const record of agents.values()) syncRecord(record)
  }

  async function recheckAll() {
    await Promise.all([...agents.values()].map(record => reconcile(record)))
  }

  async function buildState() {
    const service = presetsService()
    let presets = []
    if (service?.list !== undefined) {
      try {
        const rows = await service.list()
        const defaultId = service.defaultId
        presets = rows.map(row => ({
          id: row.id,
          ...(row.name === undefined ? {} : { name: row.name }),
          ...(row.description === undefined ? {} : { description: row.description }),
          ...(row.order === undefined ? {} : { order: row.order }),
          ...(row.broken === undefined ? {} : { broken: row.broken }),
          isDefault: row.id === defaultId,
          injected: isInjected(row.id),
        }))
      } catch (error) {
        ctx.logger?.warn?.(`dsh-preset-persona: could not list presets: ${String(error)}`)
      }
    }
    return {
      text: readPersona(),
      presets,
      enabled: [...enabled].sort(),
    }
  }

  // Register lifecycle cleanup before any agent-scope registration or route
  // setup: activation can fail later, and the agent registrations must still
  // be torn down with this plugin.
  ctx.effect(() => () => {
    disposed = true
    for (const record of [...agents.values()]) {
      if (agents.get(record.agent.id) === record) agents.delete(record.agent.id)
      disposeSections(record)
      const detach = record.detach
      record.detach = undefined
      try { detach?.() } catch {}
    }
    agents.clear()
  }, 'dsh-preset-persona: lifecycle')

  ctx.on('agent/created', async ({ agent }) => {
    await attachAgent(agent)
  })

  ctx.on('agent-preset/selected', (sessionId, agentPreset) => {
    if (typeof sessionId !== 'string' || typeof agentPreset !== 'string') return
    const record = agents.get(sessionId)
    if (record !== undefined) {
      void updatePreset(record, agentPreset)
      return
    }
    const live = ctx.get('agents')?.get?.(sessionId)
    if (live !== undefined) void attachAgent(live, agentPreset)
  })

  ctx.on('app-boot/config-reload', () => {
    void recheckAll()
  })

  // Attach Agents that already exist when this plugin loads or reloads.
  for (const agent of ctx.get('agents')?.list?.() ?? []) {
    void attachAgent(agent)
  }

  // The persona Host feature works without the Web UI; only the editor route
  // needs webServer, so register it as an optional child instead of gating the
  // whole plugin on that service.
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ROUTE,
      auth: 'required',
      handler: async (req, res, peer) => {
        if (peer?.principal.kind !== 'owner') {
          send(res, 403, { error: 'forbidden' })
          return
        }
        if (req.method === 'GET') {
          try {
            send(res, 200, await buildState())
          } catch (error) {
            send(res, 500, { error: 'internal-error', message: String(error?.message ?? error) })
          }
          return
        }
        if (req.method === 'POST' || req.method === 'PUT') {
          try {
            const raw = await readBody(req)
            const body = JSON.parse(raw)
            if (body === null || typeof body !== 'object') {
              send(res, 400, { error: 'invalid-body' })
              return
            }
            const hasText = body.text !== undefined
            const hasEnabled = body.enabled !== undefined
            if (!hasText && !hasEnabled) {
              send(res, 400, { error: 'invalid-body', message: 'provide text or enabled' })
              return
            }
            if (hasText && typeof body.text !== 'string') {
              send(res, 400, { error: 'invalid-body', message: 'text must be a string' })
              return
            }
            if (hasEnabled && (!Array.isArray(body.enabled) || body.enabled.some(item => typeof item !== 'string'))) {
              send(res, 400, { error: 'invalid-body', message: 'enabled must be an array of preset ids' })
              return
            }
            if (hasText) atomicWrite(file, body.text)
            if (hasEnabled) {
              const nextEnabled = stringSet(body.enabled)
              saveEnabled(settingsFile, nextEnabled)
              enabled = nextEnabled
              await reconcileUnknown()
              syncAll()
            }
            send(res, 200, { ok: true, ...(await buildState()) })
          } catch (error) {
            const message = String(error?.message ?? error)
            if (error instanceof BodyTooLargeError) {
              send(res, 413, { error: 'too-large', message })
            } else if (error instanceof SyntaxError) {
              send(res, 400, { error: 'invalid-json', message })
            } else {
              send(res, 500, { error: 'request-failed', message })
            }
          }
          return
        }
        res.setHeader('allow', 'GET, POST, PUT')
        send(res, 405, { error: 'method-not-allowed' })
      },
    }), 'dsh-preset-persona: /dsh-preset-persona route')
  })
}
