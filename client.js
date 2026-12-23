/**
 * Browser half of the 全局人设 bundle: edits the persona text and toggles
 * which dynamically listed Agent presets receive the injected persona.
 */
window.__ModuleLoader__.load({
  id: 'dsh-preset-persona',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useRef, useState } = React
    const h = React.createElement
    const FALLBACK = '#6b7280'
    const NS = 'dsh-preset-persona'
    const ROUTE = '/dsh-preset-persona'

    const zh = {
      'title.persona': '人设内容',
      'title.presets': '注入到 Agent 预设',
      'summary.loading': '读取中…',
      'summary.error': '读取失败',
      'summary.editingDirty': '编辑中 · 有未保存修改',
      'summary.editing': '编辑中…',
      'summary.dirty': '有未保存修改',
      'summary.chars': '{count} 字',
      'summary.empty': '空',
      'summary.noPresets': '暂无预设',
      'summary.injected': '已注入 {count} / {total}',
      'hint.editing': '编辑中：修改后点击保存，下一轮对话自动生效，无需重启或重载。',
      'hint.reading': '点击「编辑」按钮进入编辑，防止误写；保存后下一轮对话自动生效，无需重启或重载。',
      'hint.template': '人设文本会按提示词模板解析 {{变量}}；未知或格式错误的引用会导致该 Agent 的提示词组装失败。',
      'placeholder.loading': '正在读取人设…',
      'placeholder.readonly': '点击「编辑」按钮修改人设内容',
      'title.readonly': '点击「编辑」按钮进入编辑',
      'button.edit': '编辑',
      'button.save': '保存',
      'button.saving': '保存中…',
      'button.undo': '撤销修改',
      'button.exit': '退出编辑',
      'button.retry': '重试',
      'button.copy': '复制',
      'status.saved': '当前内容已保存',
      'note.saved': '已保存，下一轮对话将使用新人设。',
      'note.toggled': '已更新注入开关，下一轮对话生效。',
      'note.copied': '已复制人设内容',
      'error.read': '读取失败：{message}',
      'error.save': '保存失败：{message}',
      'error.toggle': '开关保存失败：{message}',
      'error.copy': '复制失败：{message}',
      'hint.presets': '预设列表从 DSH 动态获取。开关打开时，该预设的会话会注入上面的人设；关闭时恢复该预设原本的人设。所有预设默认关闭。',
      'hint.noPresets': '未找到可用的 Agent 预设。',
      'badge.default': '默认',
      'badge.failed': '加载失败',
      'row.injected': '已注入',
      'row.notInjected': '未注入',
      'switch.label': '切换是否向预设「{name}」注入人设',
    }

    const en = {
      'title.persona': 'Persona content',
      'title.presets': 'Inject into Agent presets',
      'summary.loading': 'Loading…',
      'summary.error': 'Failed to load',
      'summary.editingDirty': 'Editing · unsaved changes',
      'summary.editing': 'Editing…',
      'summary.dirty': 'Unsaved changes',
      'summary.chars': '{count} chars',
      'summary.empty': 'Empty',
      'summary.noPresets': 'No presets',
      'summary.injected': 'Injected {count} / {total}',
      'hint.editing': 'Editing: click Save; the next turn uses the new persona without restart or reload.',
      'hint.reading': 'Click Edit to modify the persona and avoid accidental edits. After saving, the next turn uses it without restart or reload.',
      'hint.template': 'Persona text is interpolated as a prompt template; unknown or malformed {{variable}} references make prompt assembly fail.',
      'placeholder.loading': 'Loading persona…',
      'placeholder.readonly': 'Click Edit to modify the persona',
      'title.readonly': 'Click Edit to start editing',
      'button.edit': 'Edit',
      'button.save': 'Save',
      'button.saving': 'Saving…',
      'button.undo': 'Discard changes',
      'button.exit': 'Exit editing',
      'button.retry': 'Retry',
      'button.copy': 'Copy',
      'status.saved': 'Saved',
      'note.saved': 'Saved; the next turn will use the new persona.',
      'note.toggled': 'Injection switches updated; effective on the next turn.',
      'note.copied': 'Persona copied',
      'error.read': 'Failed to load: {message}',
      'error.save': 'Failed to save: {message}',
      'error.toggle': 'Failed to save switch: {message}',
      'error.copy': 'Copy failed: {message}',
      'hint.presets': 'Presets are read live from DSH. When a switch is on, sessions of that preset receive the persona above; when off, the preset keeps its original persona. Every preset starts off.',
      'hint.noPresets': 'No Agent presets found.',
      'badge.default': 'Default',
      'badge.failed': 'Failed to load',
      'row.injected': 'Injected',
      'row.notInjected': 'Not injected',
      'switch.label': 'Toggle persona injection for preset "{name}"',
    }

    const BUILTIN_KEYS = {
      standard: ['presetStandardName', 'presetStandardDescription'],
      chat: ['presetChatName', 'presetChatDescription'],
      ptc: ['presetPtcName', 'presetPtcDescription'],
      minimal: ['presetMinimalName', 'presetMinimalDescription'],
      cordis: ['presetCordisName', 'presetCordisDescription'],
    }

    function presetDisplay(preset, presetT) {
      const keys = BUILTIN_KEYS[preset.id]
      if (keys !== undefined && typeof presetT === 'function') {
        const name = presetT(keys[0])
        const description = presetT(keys[1])
        if (typeof name === 'string' && name !== '' && name !== keys[0]) {
          return { name, description: typeof description === 'string' && description !== keys[1] ? description : '' }
        }
      }
      return {
        name: typeof preset.name === 'string' && preset.name !== '' ? preset.name : preset.id,
        description: typeof preset.description === 'string' ? preset.description : '',
      }
    }

    async function request(method, body) {
      const response = await fetch(ROUTE, {
        method,
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      if (!response.ok) {
        let detail = 'HTTP ' + response.status
        try {
          const data = await response.json()
          if (data && typeof data.message === 'string') detail += ': ' + data.message
        } catch (_) {}
        throw new Error(detail)
      }
      return response.json()
    }

    const styles = {
      root: { display: 'flex', flexDirection: 'column', gap: '18px', color: 'var(--dsw-alias-label-primary, inherit)' },
      block: { display: 'flex', flexDirection: 'column', gap: '10px' },
      heading: { margin: 0, fontSize: '15px', fontWeight: 600, lineHeight: '22px' },
      hint: { margin: 0, fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary, ' + FALLBACK + ')' },
      textarea: {
        width: '100%', minHeight: '320px', resize: 'vertical', boxSizing: 'border-box',
        borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))',
        background: 'var(--dsw-specific-input-major, transparent)', color: 'inherit',
        padding: '10px 12px', fontFamily: 'var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)',
        fontSize: '12.5px', lineHeight: 1.55, outline: 'none',
      },
      actions: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
      primary: {
        border: 'none', borderRadius: '6px', padding: '6px 14px', fontSize: '13px', fontWeight: 500,
        cursor: 'pointer', background: 'var(--dsw-alias-state-business-primary, #4f7cff)', color: '#fff',
      },
      secondary: {
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))', borderRadius: '6px',
        padding: '6px 12px', fontSize: '13px', cursor: 'pointer', background: 'transparent',
        color: 'var(--dsw-alias-label-primary, inherit)',
      },
      status: { fontSize: '12px', lineHeight: '18px' },
      list: { display: 'flex', flexDirection: 'column', gap: '8px' },
      row: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px',
        padding: '10px 12px', borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))',
        background: 'var(--dsw-alias-bg-module-platform, transparent)',
      },
      rowInfo: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 },
      rowTitle: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 500, lineHeight: '20px' },
      rowDesc: { fontSize: '12px', lineHeight: '17px', color: 'var(--dsw-alias-label-tertiary, ' + FALLBACK + ')', overflowWrap: 'anywhere' },
      badge: {
        fontSize: '11px', lineHeight: '16px', padding: '0 6px', borderRadius: '999px',
        color: 'var(--dsw-alias-label-tertiary, ' + FALLBACK + ')',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))',
      },
      panel: {
        borderRadius: '10px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))',
        background: 'var(--dsw-alias-bg-module-platform, transparent)',
        overflow: 'hidden',
      },
      panelHeader: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
        width: '100%', padding: '12px 14px', border: 'none', background: 'transparent',
        color: 'inherit', cursor: 'pointer', textAlign: 'left', font: 'inherit',
      },
      panelTitleWrap: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexWrap: 'wrap' },
      panelTitle: { margin: 0, fontSize: '15px', fontWeight: 600, lineHeight: '22px' },
      panelSummary: { fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary, ' + FALLBACK + ')' },
      panelBody: {
        display: 'flex', flexDirection: 'column', gap: '10px',
        padding: '12px 14px 14px',
        borderTop: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.18))',
      },
      headerStatus: {
        fontSize: '12px', lineHeight: '17px', textAlign: 'left',
        minWidth: 0, overflowWrap: 'anywhere',
      },
    }

    function Switch({ checked, disabled, label, onChange }) {
      const track = {
        position: 'relative', width: '34px', height: '20px', padding: 0, flex: 'none',
        borderRadius: '999px', border: 'none', cursor: disabled ? 'default' : 'pointer',
        background: checked ? 'var(--dsw-alias-state-business-primary, #4f7cff)' : 'var(--dsw-alias-border-l3, rgba(128,128,128,0.45))',
        opacity: disabled ? 0.55 : 1, transition: 'background 0.16s ease',
      }
      const knob = {
        position: 'absolute', top: '2px', left: checked ? '16px' : '2px', width: '16px', height: '16px',
        borderRadius: '50%', background: '#fff', transition: 'left 0.16s ease',
        boxShadow: '0 1px 2px rgba(0,0,0,0.25)',
      }
      return h('button', {
        type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, title: label,
        disabled, style: track, onClick: () => onChange(!checked),
      }, h('span', { style: knob }))
    }

    function Chevron({ open }) {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 14 14', fill: 'none', 'aria-hidden': 'true',
        style: {
          flex: 'none', color: 'var(--dsw-alias-label-tertiary, ' + FALLBACK + ')',
          transition: 'transform 0.16s ease', transform: open ? 'rotate(90deg)' : 'rotate(0deg)',
        },
      }, h('path', {
        d: 'M5 3L9 7L5 11', stroke: 'currentColor', strokeWidth: 1.6,
        strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function PersonaEditor(props) {
      const t = props.t
      const presetT = props.presetT
      const [text, setText] = useState('')
      const [saved, setSaved] = useState('')
      const [presets, setPresets] = useState([])
      const [phase, setPhase] = useState('loading')
      const [loadFailed, setLoadFailed] = useState(false)
      const [toggleBusy, setToggleBusy] = useState(null)
      const [personaError, setPersonaError] = useState('')
      const [personaNote, setPersonaNote] = useState('')
      const [presetError, setPresetError] = useState('')
      const [presetNote, setPresetNote] = useState('')
      const [openSection, setOpenSection] = useState(null)
      const [editing, setEditing] = useState(false)
      const alive = useRef(true)

      useEffect(() => {
        if (personaError === '' && personaNote === '') return undefined
        const timer = setTimeout(() => {
          setPersonaError('')
          setPersonaNote('')
        }, 3000)
        return () => clearTimeout(timer)
      }, [personaError, personaNote])

      useEffect(() => {
        if (presetError === '' && presetNote === '') return undefined
        const timer = setTimeout(() => {
          setPresetError('')
          setPresetNote('')
        }, 3000)
        return () => clearTimeout(timer)
      }, [presetError, presetNote])

      const applyState = useCallback(data => {
        if (data && Array.isArray(data.presets)) setPresets(data.presets)
      }, [])

      useEffect(() => {
        alive.current = true
        return () => { alive.current = false }
      }, [])

      const load = useCallback(async () => {
        if (!alive.current) return
        setPhase('loading')
        setLoadFailed(false)
        setPersonaError('')
        setPersonaNote('')
        try {
          const data = await request('GET')
          if (!alive.current) return
          const value = typeof data.text === 'string' ? data.text : ''
          setText(value)
          setSaved(value)
          applyState(data)
          setPhase('ready')
        } catch (err) {
          if (!alive.current) return
          setLoadFailed(true)
          setPhase('ready')
          setPersonaError(t('error.read', { message: String(err && err.message ? err.message : err) }))
        }
      }, [applyState, t])

      useEffect(() => {
        void load()
      }, [load])

      const save = useCallback(async () => {
        setPhase('saving')
        setPersonaError('')
        setPersonaNote('')
        try {
          const data = await request('POST', { text })
          const value = typeof data.text === 'string' ? data.text : text
          setText(value)
          setSaved(value)
          applyState(data)
          setLoadFailed(false)
          setPhase('ready')
          setEditing(false)
          setPersonaNote(t('note.saved'))
        } catch (err) {
          setPhase('ready')
          setPersonaError(t('error.save', { message: String(err && err.message ? err.message : err) }))
        }
      }, [text, applyState, t])

      const copyPersona = useCallback(async () => {
        if (text === '') return
        try {
          if (typeof navigator === 'undefined' || navigator.clipboard === undefined
            || typeof navigator.clipboard.writeText !== 'function') {
            throw new Error('Clipboard API unavailable')
          }
          await navigator.clipboard.writeText(text)
          setPersonaError('')
          setPersonaNote(t('note.copied'))
        } catch (err) {
          setPersonaNote('')
          setPersonaError(t('error.copy', { message: String(err && err.message ? err.message : err) }))
        }
      }, [text, t])

      const togglePreset = useCallback(async (id, nextInjected) => {
        const nextEnabled = presets
          .filter(preset => (preset.id === id ? nextInjected : preset.injected))
          .map(preset => preset.id)
        setToggleBusy(id)
        setPresetError('')
        setPresetNote('')
        try {
          const data = await request('POST', { enabled: nextEnabled })
          applyState(data)
          setPresetNote(t('note.toggled'))
        } catch (err) {
          setPresetError(t('error.toggle', { message: String(err && err.message ? err.message : err) }))
        } finally {
          setToggleBusy(null)
        }
      }, [presets, applyState, t])

      const dirty = text !== saved
      const busy = phase === 'loading' || phase === 'saving'
      const errorColor = 'var(--dsw-alias-state-error-primary, #dc2626)'
      const mutedColor = 'var(--dsw-alias-label-tertiary, ' + FALLBACK + ')'
      const personaOpen = openSection === 'persona'
      const presetsOpen = openSection === 'presets'
      const injectedCount = presets.filter(preset => preset.injected === true).length
      const personaSummary = phase === 'loading'
        ? t('summary.loading')
        : loadFailed
          ? t('summary.error')
          : editing
            ? (dirty ? t('summary.editingDirty') : t('summary.editing'))
            : (dirty ? t('summary.dirty') : (text.length > 0 ? t('summary.chars', { count: text.length }) : t('summary.empty')))
      const presetsSummary = presets.length === 0
        ? t('summary.noPresets')
        : t('summary.injected', { count: injectedCount, total: presets.length })
      const toggleSection = id => { setOpenSection(current => (current === id ? null : id)) }
      const personaStatus = personaError || personaNote
      const presetStatus = presetError || presetNote

      return h('section', { style: styles.root },
        h('div', { style: styles.panel },
          h('button', {
            type: 'button', style: styles.panelHeader, 'aria-expanded': personaOpen,
            onClick: () => { if (personaOpen) setEditing(false); toggleSection('persona') },
          },
            h('span', { style: styles.panelTitleWrap },
              h('span', { role: 'heading', 'aria-level': 3, style: styles.panelTitle }, t('title.persona')),
              h('span', { style: styles.panelSummary }, personaSummary),
              personaStatus
                ? h('span', {
                    style: { ...styles.headerStatus, color: personaError ? errorColor : mutedColor },
                    title: personaStatus,
                  }, personaStatus)
                : null,
            ),
            h(Chevron, { open: personaOpen }),
          ),
          personaOpen ? h('div', { style: styles.panelBody },
            h('p', { style: styles.hint }, editing ? t('hint.editing') : t('hint.reading')),
            h('textarea', {
              style: { ...styles.textarea, cursor: editing ? 'text' : 'default', caretColor: editing ? 'auto' : 'transparent' },
              value: text,
              rows: 18,
              spellCheck: false,
              disabled: busy,
              readOnly: !editing,
              placeholder: phase === 'loading' ? t('placeholder.loading') : t('placeholder.readonly'),
              title: editing ? undefined : t('title.readonly'),
              onChange: event => { if (editing) { setText(event.target.value); setPersonaNote('') } },
            }),
            h('p', { style: styles.hint }, t('hint.template')),
            h('div', { style: styles.actions },
              editing
                ? h('button', {
                    type: 'button',
                    style: { ...styles.primary, opacity: busy || !dirty ? 0.5 : 1, cursor: busy || !dirty ? 'default' : 'pointer' },
                    disabled: busy || !dirty,
                    onClick: () => { void save() },
                  }, phase === 'saving' ? t('button.saving') : t('button.save'))
                : h('button', {
                    type: 'button',
                    style: { ...styles.primary, opacity: busy || loadFailed ? 0.5 : 1, cursor: busy || loadFailed ? 'default' : 'pointer' },
                    disabled: busy || loadFailed,
                    onClick: () => { setEditing(true); setPersonaError(''); setPersonaNote('') },
                  }, t('button.edit')),
              !editing
                ? h('button', {
                    type: 'button', style: styles.secondary,
                    disabled: busy || loadFailed || text.length === 0,
                    onClick: () => { void copyPersona() },
                  }, t('button.copy'))
                : null,
              editing
                ? h('button', {
                    type: 'button', style: styles.secondary,
                    disabled: phase === 'saving',
                    onClick: () => { setText(saved); setPersonaError(''); setPersonaNote(''); setPhase('ready'); setEditing(false) },
                  }, dirty ? t('button.undo') : t('button.exit'))
                : null,
              loadFailed
                ? h('button', {
                    type: 'button', style: styles.secondary,
                    disabled: busy,
                    onClick: () => { void load() },
                  }, t('button.retry'))
                : null,
            ),
          ) : null,
        ),
        h('div', { style: styles.panel },
          h('button', {
            type: 'button', style: styles.panelHeader, 'aria-expanded': presetsOpen,
            onClick: () => toggleSection('presets'),
          },
            h('span', { style: styles.panelTitleWrap },
              h('span', { role: 'heading', 'aria-level': 3, style: styles.panelTitle }, t('title.presets')),
              h('span', { style: styles.panelSummary }, presetsSummary),
              presetStatus
                ? h('span', {
                    style: { ...styles.headerStatus, color: presetError ? errorColor : mutedColor },
                    title: presetStatus,
                  }, presetStatus)
                : null,
            ),
            h(Chevron, { open: presetsOpen }),
          ),
          presetsOpen ? h('div', { style: styles.panelBody },
            h('p', { style: styles.hint }, t('hint.presets')),
            loadFailed
              ? h('div', { style: styles.actions },
                  h('button', {
                    type: 'button', style: styles.secondary,
                    disabled: busy,
                    onClick: () => { void load() },
                  }, t('button.retry')),
                )
              : null,
            presets.length === 0
              ? h('p', { style: styles.hint }, t('hint.noPresets'))
              : h('div', { style: styles.list }, presets.map(preset => {
                  const display = presetDisplay(preset, presetT)
                  const name = display.name
                  const disabled = phase === 'loading' || toggleBusy !== null
                  return h('div', { key: preset.id, style: styles.row },
                    h('div', { style: styles.rowInfo },
                      h('div', { style: styles.rowTitle },
                        h('span', null, name),
                        preset.isDefault === true ? h('span', { style: styles.badge }, t('badge.default')) : null,
                        preset.broken !== undefined ? h('span', { style: { ...styles.badge, color: errorColor } }, t('badge.failed')) : null,
                      ),
                      h('div', { style: styles.rowDesc },
                        (display.description || preset.id) + ' · ' + (preset.injected ? t('row.injected') : t('row.notInjected')),
                      ),
                    ),
                    h(Switch, {
                      checked: preset.injected === true,
                      disabled,
                      label: t('switch.label', { name }),
                      onChange: next => { void togglePreset(preset.id, next) },
                    }),
                  )
                })),
          ) : null,
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }))
        const presetT = ctx.locale.bind('settings.agentPreset')
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: 'dsh-preset-persona',
          locale: NS,
          inject: () => ({ presetT }),
        }, PersonaEditor))
      },
    }
  },
})
