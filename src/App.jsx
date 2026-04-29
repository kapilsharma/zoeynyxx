import { useState, useEffect, useRef, useMemo } from 'react'
import JsonNode from './components/JsonTree.jsx'
import { localAdapter } from './storage.js'
import { DataContext } from './context.js'

const btn = 'px-3 py-1.5 text-sm rounded border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors'
const input = 'px-2 py-1 text-sm rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-blue-500'

function emptyFromPreset(preset) {
  const out = {}
  const sections = Object.keys(preset || {})
  for (const section of sections) {
    const cfg = preset[section] || {}
    const hasRelations = cfg.relations && Object.keys(cfg.relations).length > 0
    const isReferenced = Object.values(preset).some(
      (c) => c.relations && Object.values(c.relations).some((r) => r.to === section),
    )
    out[section] = hasRelations || isReferenced ? [] : {}
  }
  return out
}

function normalizePreset(raw) {
  const out = {}
  for (const [k, v] of Object.entries(raw || {})) {
    if (Array.isArray(v)) out[k] = { fields: v, relations: {} }
    else out[k] = { fields: (v && v.fields) || [], relations: (v && v.relations) || {} }
  }
  return out
}

function mirrorBidirectionalRelations(data, preset) {
  if (!data || !preset) return data

  // Pass 1: collect missing back-refs.
  // backRefs[targetSection][targetItemId][inverseField] = Set<ownerId>
  const backRefs = {}

  const sectionKeys = new Set([
    ...Object.keys(preset),
    ...Object.keys(data._relations || {}),
  ])

  for (const section of sectionKeys) {
    if (!Array.isArray(data[section])) continue
    const presetRel = (preset[section] && preset[section].relations) || {}
    const userRel = (data._relations && data._relations[section]) || {}
    const relations = { ...presetRel, ...userRel }
    if (Object.keys(relations).length === 0) continue

    for (const [field, rel] of Object.entries(relations)) {
      const inverseField = rel.inverse || (rel.symmetric ? field : null)
      if (!inverseField) continue
      const targetSection = rel.to
      if (!Array.isArray(data[targetSection])) continue

      // Existing back-ref sets per target item: Map<targetId, Set<idsAlreadyReferenced>>
      const targetExisting = new Map()
      for (const t of data[targetSection]) {
        if (!t || !t.id) continue
        const refs = Array.isArray(t[inverseField]) ? t[inverseField] : []
        const refSet = new Set()
        for (const r of refs) {
          const rid = typeof r === 'string' ? r : r && r.ref
          if (rid) refSet.add(rid)
        }
        targetExisting.set(t.id, refSet)
      }

      // For each owner item's forward ref, ensure target item has the back-ref.
      for (const ownerItem of data[section]) {
        if (!ownerItem || !ownerItem.id) continue
        const refs = Array.isArray(ownerItem[field]) ? ownerItem[field] : []
        for (const r of refs) {
          const targetId = typeof r === 'string' ? r : r && r.ref
          if (!targetId || targetId === ownerItem.id) continue
          const existing = targetExisting.get(targetId)
          if (!existing) continue
          if (existing.has(ownerItem.id)) continue
          if (!backRefs[targetSection]) backRefs[targetSection] = {}
          if (!backRefs[targetSection][targetId]) backRefs[targetSection][targetId] = {}
          if (!backRefs[targetSection][targetId][inverseField]) {
            backRefs[targetSection][targetId][inverseField] = new Set()
          }
          backRefs[targetSection][targetId][inverseField].add(ownerItem.id)
        }
      }
    }
  }

  if (Object.keys(backRefs).length === 0) return data

  // Pass 2: apply collected back-refs.
  const out = { ...data }
  for (const [section, byId] of Object.entries(backRefs)) {
    out[section] = out[section].map((item) => {
      if (!item || !item.id || !byId[item.id]) return item
      let updated = { ...item }
      for (const [fld, ids] of Object.entries(byId[item.id])) {
        const cur = Array.isArray(updated[fld]) ? updated[fld] : []
        const additions = Array.from(ids).map((id) => ({ ref: id, note: '' }))
        updated[fld] = [...cur, ...additions]
      }
      return updated
    })
  }
  return out
}

function ensureIds(data) {
  if (!data || typeof data !== 'object') return data
  const out = {}
  for (const [k, v] of Object.entries(data)) {
    if (k.startsWith('_')) {
      out[k] = v
      continue
    }
    if (Array.isArray(v)) {
      out[k] = v.map((item) => {
        if (item && typeof item === 'object' && !Array.isArray(item) && !item.id) {
          return { id: crypto.randomUUID(), ...item }
        }
        return item
      })
    } else {
      out[k] = v
    }
  }
  return out
}

const SPECIAL_ROUTES = new Set(['docs', 'logs'])

function DocsPane({ file, title }) {
  const [html, setHtml] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    setHtml(null)
    setError(null)
    Promise.all([
      fetch(`${import.meta.env.BASE_URL}${file}`).then((r) => {
        if (!r.ok) throw new Error(`${r.status} fetching ${file}`)
        return r.text()
      }),
      import('marked'),
    ])
      .then(([md, mod]) => {
        setHtml(mod.marked.parse(md))
      })
      .catch((e) => setError(e.message))
  }, [file])

  return (
    <div className="max-w-3xl">
      <h2 className="text-xl font-semibold mb-4">{title}</h2>
      {error ? (
        <div className="text-red-500 text-sm">Error loading {file}: {error}</div>
      ) : html === null ? (
        <div className="text-neutral-500 italic">Loading…</div>
      ) : (
        <div className="markdown" dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </div>
  )
}

function parseHashToKey() {
  if (typeof window === 'undefined') return null
  const raw = window.location.hash.replace(/^#\/?/, '')
  try {
    const decoded = decodeURIComponent(raw)
    return decoded || null
  } catch {
    return null
  }
}

function goTo(key) {
  const newHash = key ? `#/${encodeURIComponent(key)}` : '#/'
  if (window.location.hash !== newHash) {
    window.location.hash = newHash
  }
}

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('author:theme') || 'dark')
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    localStorage.setItem('author:theme', theme)
  }, [theme])
  return [theme, setTheme]
}

function defaultInverseFor(target, ownerSection, fieldKey) {
  if (!target) return ''
  return target === ownerSection ? fieldKey : ownerSection || ''
}

function RelationModal({ config, sections, onClose }) {
  const [target, setTarget] = useState('')
  const [inverse, setInverse] = useState('')

  useEffect(() => {
    if (config) {
      const t = sections[0] || ''
      setTarget(t)
      setInverse(defaultInverseFor(t, config.ownerSection, config.fieldKey))
    }
  }, [config])

  if (!config) return null

  const { fieldKey, hasContents, ownerSection, onConfirm } = config
  const hasTargets = sections.length > 0

  const handleTargetChange = (newTarget) => {
    setTarget(newTarget)
    setInverse(defaultInverseFor(newTarget, ownerSection, fieldKey))
  }

  const handleConfirm = () => {
    if (!target) return
    onConfirm({ target, inverse: inverse.trim() })
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={onClose}>
      <div
        className="bg-white dark:bg-neutral-900 rounded-lg p-6 w-full max-w-lg shadow-xl border border-neutral-200 dark:border-neutral-800"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold mb-2 text-neutral-900 dark:text-neutral-100">
          Make <code className="px-1 bg-neutral-100 dark:bg-neutral-800 rounded">{fieldKey}</code> a relation
        </h2>
        <p className="text-sm text-neutral-500 mb-4">
          The field becomes a reference to items in another section. You can edit per-link notes and
          add existing entries or create new ones from a dropdown.
        </p>

        {!hasTargets ? (
          <div className="mb-4 p-3 rounded border border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-900/20 text-sm text-amber-800 dark:text-amber-200">
            No array sections available to relate to. Create or convert a section to a list first.
          </div>
        ) : (
          <>
            <label className="block mb-1 text-sm text-neutral-700 dark:text-neutral-300">
              Target section
            </label>
            <select
              className={input + ' w-full mb-4'}
              value={target}
              onChange={(e) => handleTargetChange(e.target.value)}
            >
              {sections.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <label className="block mb-1 text-sm text-neutral-700 dark:text-neutral-300">
              Inverse field on <code className="px-1 bg-neutral-100 dark:bg-neutral-800 rounded">{target || '?'}</code>
            </label>
            <input
              type="text"
              className={input + ' w-full mb-1'}
              value={inverse}
              onChange={(e) => setInverse(e.target.value)}
              placeholder="(leave blank for one-sided)"
            />
            <p className="text-xs text-neutral-500 mb-4">
              When set, adding or removing a link mirrors to a field of this name on the target.
              For two-character sections like <em>friends</em>, use the same field name on both sides.
              Leave blank if you want a one-way reference.
            </p>

            {hasContents && (
              <div className="mb-4 p-3 rounded border border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-900/20 text-sm text-amber-800 dark:text-amber-200">
                Field currently has content. Converting will discard it.
              </div>
            )}
          </>
        )}

        <div className="flex gap-2 justify-end">
          <button className={btn} onClick={onClose}>Cancel</button>
          <button
            className={btn + ' bg-blue-600 text-white border-blue-600 hover:bg-blue-700 disabled:opacity-50'}
            onClick={handleConfirm}
            disabled={!hasTargets || !target}
          >
            Create relation
          </button>
        </div>
      </div>
    </div>
  )
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function buildFilename(base, addDate, addTime, now = new Date()) {
  const parts = [(base || 'author').trim() || 'author']
  if (addDate) {
    parts.push(`${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`)
  }
  if (addTime) {
    parts.push(`${pad2(now.getHours())}-${pad2(now.getMinutes())}-${pad2(now.getSeconds())}`)
  }
  return parts.join('-') + '.json'
}

function SaveFileModal({ open, data, onClose }) {
  const [name, setName] = useState('author')
  const [addDate, setAddDate] = useState(true)
  const [addTime, setAddTime] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    if (open) {
      setName('author')
      setAddDate(true)
      setAddTime(false)
      setTimeout(() => inputRef.current && inputRef.current.select(), 0)
    }
  }, [open])

  if (!open) return null

  const filename = buildFilename(name, addDate, addTime)

  const handleSave = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={onClose}>
      <div
        className="bg-white dark:bg-neutral-900 rounded-lg p-6 w-full max-w-md shadow-xl border border-neutral-200 dark:border-neutral-800"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold mb-4 text-neutral-900 dark:text-neutral-100">Save to file</h2>

        <label className="block mb-1 text-sm text-neutral-700 dark:text-neutral-300">File name</label>
        <input
          ref={inputRef}
          type="text"
          className={input + ' w-full mb-4'}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSave() }}
        />

        <label className="flex items-center gap-2 mb-2 text-sm text-neutral-700 dark:text-neutral-300 cursor-pointer">
          <input type="checkbox" checked={addDate} onChange={(e) => setAddDate(e.target.checked)} />
          Add date
        </label>
        <label className="flex items-center gap-2 mb-4 text-sm text-neutral-700 dark:text-neutral-300 cursor-pointer">
          <input type="checkbox" checked={addTime} onChange={(e) => setAddTime(e.target.checked)} />
          Add time
        </label>

        <div className="text-xs text-neutral-500 mb-4">
          Will save as <code className="px-1 bg-neutral-100 dark:bg-neutral-800 rounded">{filename}</code>
        </div>

        <div className="flex gap-2 justify-end">
          <button className={btn} onClick={onClose}>Cancel</button>
          <button
            className={btn + ' bg-blue-600 text-white border-blue-600 hover:bg-blue-700'}
            onClick={handleSave}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

function HomePane({ data, onNew, onLoad }) {
  const fileInputRef = useRef(null)
  const [saveOpen, setSaveOpen] = useState(false)

  const handleNew = () => {
    if (!window.confirm('Start a new project? Current data will be replaced.')) return
    onNew()
  }

  const handleFileChange = (e) => {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result)
        if (!window.confirm(`Load "${file.name}"? Current data will be replaced.`)) return
        onLoad(parsed, file.name)
      } catch (err) {
        alert(`Could not parse JSON: ${err.message}`)
      }
    }
    reader.readAsText(file)
  }

  return (
    <div className="max-w-2xl">
      <h2 className="text-xl font-semibold mb-6">Project</h2>

      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <button className={btn + ' min-w-36'} onClick={handleNew}>New project</button>
          <span className="text-sm text-neutral-500">
            Start fresh with empty sections from the preset. Replaces current data.
          </span>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button className={btn + ' min-w-36'} onClick={() => fileInputRef.current && fileInputRef.current.click()}>
            Open file…
          </button>
          <span className="text-sm text-neutral-500">Load a JSON file from disk.</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button className={btn + ' min-w-36'} onClick={() => setSaveOpen(true)}>Save to file</button>
          <span className="text-sm text-neutral-500">Download the current project as JSON.</span>
        </div>
      </div>

      <hr className="my-8 border-neutral-200 dark:border-neutral-800" />

      <div className="text-sm text-neutral-500 space-y-2">
        <p>
          Data is auto-saved to this browser's local storage under <code className="px-1 bg-neutral-100 dark:bg-neutral-800 rounded">author:data</code>.
          It's per-device and gets cleared if you clear site data — use <strong>Save to file</strong> for backups.
        </p>
      </div>

      <SaveFileModal open={saveOpen} data={data} onClose={() => setSaveOpen(false)} />
    </div>
  )
}

export default function App() {
  const [theme, setTheme] = useTheme()
  const [data, setData] = useState(null)
  const [selectedKey, setSelectedKey] = useState(() => parseHashToKey())
  const [newKey, setNewKey] = useState('')
  const [status, setStatus] = useState('')
  const [preset, setPreset] = useState({})
  const [relationModalConfig, setRelationModalConfig] = useState(null)
  const loaded = useRef(false)
  const mirroredOnce = useRef(false)

  useEffect(() => {
    Promise.all([
      localAdapter.load(),
      fetch(`${import.meta.env.BASE_URL}preset.json`)
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({})),
    ]).then(([stored, rawPreset]) => {
      const normalized = normalizePreset(rawPreset)
      setPreset(normalized)
      const initial = ensureIds(stored || emptyFromPreset(normalized))
      setData(initial)
      loaded.current = true
    })
  }, [])

  useEffect(() => {
    if (!loaded.current || !data) return
    localAdapter.save(data)
  }, [data])

  useEffect(() => {
    const sync = () => setSelectedKey(parseHashToKey())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  useEffect(() => {
    if (!loaded.current || !data || selectedKey === null) return
    if (SPECIAL_ROUTES.has(selectedKey)) return
    if (selectedKey.startsWith('_') || data[selectedKey] === undefined) {
      window.history.replaceState(null, '', '#/')
      setSelectedKey(null)
    }
  }, [selectedKey, data])

  useEffect(() => {
    if (mirroredOnce.current) return
    if (!data || !preset || Object.keys(preset).length === 0) return
    const mirrored = mirrorBidirectionalRelations(data, preset)
    if (mirrored !== data) setData(mirrored)
    mirroredOnce.current = true
  }, [data, preset])

  const updateSelected = (nv) => {
    setData((prev) => ({ ...prev, [selectedKey]: nv }))
  }

  const addTopKey = () => {
    if (!newKey || !data || newKey in data) return
    setData({ ...data, [newKey]: {} })
    goTo(newKey)
    setNewKey('')
  }

  const removeTopKey = (k) => {
    if (!confirm(`Remove "${k}" and all its contents?`)) return
    const next = { ...data }
    delete next[k]
    setData(next)
    if (selectedKey === k) {
      const keys = Object.keys(next).filter((key) => !key.startsWith('_'))
      goTo(keys[0] || null)
    }
  }

  const handleNewProject = () => {
    const empty = emptyFromPreset(preset)
    setData(empty)
    mirroredOnce.current = false
    const keys = Object.keys(empty).filter((k) => !k.startsWith('_'))
    goTo(keys[0] || null)
    setStatus('New project started.')
  }

  const handleFileLoad = (parsed, filename) => {
    const withIds = ensureIds(parsed)
    setData(withIds)
    mirroredOnce.current = false
    const keys = Object.keys(withIds).filter((k) => !k.startsWith('_'))
    goTo(keys[0] || null)
    setStatus(`Loaded ${filename}.`)
  }

  const showRelationModal = (config) => setRelationModalConfig(config)
  const contextValue = useMemo(
    () => ({ data, setData, preset, showRelationModal }),
    [data, preset],
  )

  const relationTargets = data
    ? Object.keys(data).filter((k) => !k.startsWith('_') && Array.isArray(data[k]))
    : []

  if (!data) {
    return <div className="h-full flex items-center justify-center text-neutral-500">Loading…</div>
  }

  const topKeys = Object.keys(data).filter((k) => !k.startsWith('_'))
  const sectionPreset = preset[selectedKey] || { fields: [], relations: {} }
  const userRelationsForSection =
    (data._relations && data._relations[selectedKey]) || {}
  const mergedRelations = { ...(sectionPreset.relations || {}), ...userRelationsForSection }

  return (
    <DataContext.Provider value={contextValue}>
      <div className="h-full flex flex-col bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-2 px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex-wrap">
          <h1 className="text-lg font-semibold mr-auto">📖 Author</h1>
          {status && <span className="text-xs text-neutral-500 mr-2">{status}</span>}
          <button className={btn} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </header>

        <div className="flex-1 flex min-h-0">
          <aside className="w-64 shrink-0 border-r border-neutral-200 dark:border-neutral-800 flex flex-col">
            <div className="p-2 border-b border-neutral-200 dark:border-neutral-800 flex flex-col gap-0.5">
              {[
                { key: null, label: 'Home', icon: '🏠' },
                { key: 'docs', label: 'Docs', icon: '📄' },
                { key: 'logs', label: 'Logs', icon: '📋' },
              ].map(({ key, label, icon }) => (
                <button
                  key={label}
                  className={
                    'w-full flex items-center gap-2 px-3 py-2 rounded text-sm transition-colors ' +
                    (selectedKey === key
                      ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-900 dark:text-blue-100'
                      : 'hover:bg-neutral-100 dark:hover:bg-neutral-800')
                  }
                  onClick={() => goTo(key)}
                >
                  <span>{icon}</span>
                  <span className="font-medium">{label}</span>
                </button>
              ))}
            </div>
            <div className="p-3 border-b border-neutral-200 dark:border-neutral-800 flex gap-2">
              <input
                type="text"
                className={input + ' flex-1 min-w-0'}
                placeholder="new section"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addTopKey()}
              />
              <button className={btn} onClick={addTopKey} disabled={!newKey}>+</button>
            </div>
            <nav className="flex-1 overflow-auto p-2">
              {topKeys.length === 0 && (
                <div className="p-3 text-sm italic text-neutral-500">No sections yet. Add one above.</div>
              )}
              {topKeys.map((k) => (
                <div
                  key={k}
                  className={
                    'group flex items-center gap-2 px-3 py-2 rounded cursor-pointer text-sm ' +
                    (selectedKey === k
                      ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-900 dark:text-blue-100'
                      : 'hover:bg-neutral-100 dark:hover:bg-neutral-800')
                  }
                  onClick={() => goTo(k)}
                >
                  <span className="flex-1 truncate">{k}</span>
                  <button
                    className="opacity-0 group-hover:opacity-100 text-xs text-red-600 dark:text-red-400"
                    onClick={(e) => { e.stopPropagation(); removeTopKey(k) }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </nav>
          </aside>

          <main className="flex-1 overflow-auto p-6 min-w-0">
            {selectedKey === 'docs' ? (
              <DocsPane file="docs.md" title="Docs" />
            ) : selectedKey === 'logs' ? (
              <DocsPane file="logs.md" title="Logs" />
            ) : selectedKey && data[selectedKey] !== undefined ? (
              <>
                <h2 className="text-xl font-semibold mb-4">{selectedKey}</h2>
                <JsonNode
                  value={data[selectedKey]}
                  onChange={updateSelected}
                  suggestedFields={sectionPreset.fields}
                  relations={mergedRelations}
                  ownerSection={selectedKey}
                />
              </>
            ) : (
              <HomePane data={data} onNew={handleNewProject} onLoad={handleFileLoad} />
            )}
          </main>
        </div>

        <RelationModal
          config={relationModalConfig}
          sections={relationTargets}
          onClose={() => setRelationModalConfig(null)}
        />
      </div>
    </DataContext.Provider>
  )
}
