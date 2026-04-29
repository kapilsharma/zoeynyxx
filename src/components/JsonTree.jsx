import { useState, useContext } from 'react'
import { DataContext } from '../context.js'

const HIDDEN_FIELDS = new Set(['id'])

function typeOf(v) {
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'array'
  return typeof v
}

function defaultForType(t) {
  switch (t) {
    case 'string': return ''
    case 'number': return 0
    case 'boolean': return false
    case 'array': return []
    case 'object': return {}
    case 'null': return null
    default: return ''
  }
}

function convertValue(from, to, value) {
  if (from === to) return value
  switch (to) {
    case 'string': return value == null ? '' : String(value)
    case 'number': {
      const n = Number(value)
      return Number.isFinite(n) ? n : 0
    }
    case 'boolean': return !!value
    default: return defaultForType(to)
  }
}

function genId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return 'id_' + Math.random().toString(36).slice(2) + Date.now().toString(36)
}

function sectionPrimaryField(preset, section) {
  const p = preset && preset[section]
  const fields = (p && p.fields) || []
  return fields[0] || 'name'
}

function displayName(item, primary) {
  if (!item) return '<missing>'
  return (
    item[primary] ||
    item.name ||
    item['first name'] ||
    item.title ||
    item.id ||
    '<unnamed>'
  )
}

function singular(word) {
  if (!word) return word
  return word.endsWith('s') ? word.slice(0, -1) : word
}

function scrubReferences(data, preset, removedId) {
  if (!removedId) return data
  let changed = false
  const out = { ...data }
  const sectionKeys = new Set([
    ...Object.keys(preset || {}),
    ...Object.keys((data && data._relations) || {}),
  ])
  for (const section of sectionKeys) {
    if (!Array.isArray(out[section])) continue
    const presetRel = (preset && preset[section] && preset[section].relations) || {}
    const userRel = (data && data._relations && data._relations[section]) || {}
    const allRel = { ...presetRel, ...userRel }
    const fields = Object.keys(allRel)
    if (fields.length === 0) continue
    let sectionChanged = false
    const newSection = out[section].map((item) => {
      if (!item || typeof item !== 'object') return item
      let itemChanged = false
      let nextItem = item
      for (const field of fields) {
        const refs = nextItem[field]
        if (!Array.isArray(refs)) continue
        const filtered = refs.filter((r) => {
          const id = typeof r === 'string' ? r : r && r.ref
          return id !== removedId
        })
        if (filtered.length !== refs.length) {
          if (!itemChanged) nextItem = { ...nextItem }
          nextItem[field] = filtered
          itemChanged = true
        }
      }
      if (itemChanged) sectionChanged = true
      return nextItem
    })
    if (sectionChanged) {
      out[section] = newSection
      changed = true
    }
  }
  return changed ? out : data
}

function getInverseField(relation, fieldName) {
  if (!relation) return null
  if (relation.inverse) return relation.inverse
  if (relation.symmetric) return fieldName
  return null
}

const TYPES = ['string', 'number', 'boolean', 'array', 'object', 'null']

const btn = 'px-2 py-1 text-xs rounded border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors'
const input = 'px-2 py-1 text-sm rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-blue-500'

function TypeSelect({ value, onChange, disabled, allowRelation, allowText }) {
  const opts = []
  for (const t of TYPES) {
    opts.push(t)
    if (t === 'string' && allowText) opts.push('text')
  }
  if (allowRelation) opts.push('relation')
  return (
    <select
      className={input + ' text-xs py-0.5'}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      title="change type"
    >
      {opts.map((t) => <option key={t} value={t}>{t}</option>)}
    </select>
  )
}

function Primitive({ value, onChange }) {
  const t = typeOf(value)
  if (t === 'boolean') {
    return (
      <label className="inline-flex items-center gap-2 text-sm">
        <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
        <span className="text-neutral-600 dark:text-neutral-400">{String(value)}</span>
      </label>
    )
  }
  if (t === 'null') {
    return <span className="text-sm italic text-neutral-500">null</span>
  }
  if (t === 'number') {
    return (
      <input
        type="number"
        className={input + ' w-32'}
        value={value}
        onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
      />
    )
  }
  return (
    <input
      type="text"
      className={input + ' w-full'}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

function Field({ fieldKey, value, onRename, onValueChange, onRemove, ownerSection }) {
  const ctx = useContext(DataContext)
  const t = typeOf(value)
  const isComplex = t === 'object' || t === 'array'
  const isText = !!(
    t === 'string' &&
    ctx &&
    ctx.data &&
    ctx.data._fieldTypes &&
    ctx.data._fieldTypes[ownerSection] &&
    ctx.data._fieldTypes[ownerSection][fieldKey] === 'text'
  )
  const expandable = isComplex || isText
  const [expanded, setExpanded] = useState(true)

  const count = t === 'array' ? value.length
    : t === 'object' ? Object.keys(value).length
    : isText ? value.length
    : 0
  const hasContents =
    (t === 'object' && Object.keys(value).length > 0) ||
    (t === 'array' && value.length > 0) ||
    (t === 'string' && value !== '') ||
    (t === 'number' && value !== 0) ||
    (t === 'boolean' && value !== false)
  const displayedType = isText ? 'text' : t

  const confirmDelete = () => {
    if (window.confirm(`Delete field "${fieldKey}"?`)) onRemove()
  }

  const setFieldTypeMarker = (mark) => {
    if (!ctx || !ctx.setData || !ownerSection) return
    ctx.setData((prev) => {
      const ft = { ...(prev._fieldTypes || {}) }
      const sect = { ...(ft[ownerSection] || {}) }
      if (mark) sect[fieldKey] = mark
      else delete sect[fieldKey]
      if (Object.keys(sect).length === 0) delete ft[ownerSection]
      else ft[ownerSection] = sect
      if (Object.keys(ft).length === 0) {
        const { _fieldTypes: _omit, ...rest } = prev
        return rest
      }
      return { ...prev, _fieldTypes: ft }
    })
  }

  const convertToRelation = () => {
    if (!ctx || !ctx.setData || !ctx.showRelationModal) {
      alert('Cannot create relation without a data context.')
      return
    }
    if (!ownerSection) {
      alert('Relations can only be declared inside a top-level section.')
      return
    }
    ctx.showRelationModal({
      fieldKey,
      hasContents,
      ownerSection,
      onConfirm: ({ target, inverse }) => {
        const cfg = { to: target }
        if (inverse) cfg.inverse = inverse
        ctx.setData((prev) => {
          const rels = { ...(prev._relations || {}) }
          rels[ownerSection] = { ...(rels[ownerSection] || {}), [fieldKey]: cfg }
          if (inverse) {
            const targetRels = { ...(rels[target] || {}) }
            const existing = targetRels[inverse]
            // Only write the inverse side if it doesn't already point somewhere else.
            if (!existing || (existing.to === ownerSection && existing.inverse === fieldKey)) {
              targetRels[inverse] = { to: ownerSection, inverse: fieldKey }
              rels[target] = targetRels
            }
          }
          return { ...prev, _relations: rels }
        })
        onValueChange([])
      },
    })
  }

  const handleTypeChange = (newType) => {
    if (newType === 'relation') {
      convertToRelation()
      return
    }
    if (newType === displayedType) return
    if (newType === 'text') {
      if (hasContents && t !== 'string') {
        if (!window.confirm(`Converting "${fieldKey}" to text will stringify its current value. Continue?`)) return
      }
      setFieldTypeMarker('text')
      if (t !== 'string') onValueChange(convertValue(t, 'string', value))
      return
    }
    // Leaving text for another type
    if (isText) {
      setFieldTypeMarker(null)
      if (newType === 'string') return // value already a string, just drop marker
    }
    if (hasContents && newType !== t) {
      if (!window.confirm(`Changing type will discard the current contents of "${fieldKey}". Continue?`)) return
    }
    onValueChange(convertValue(t, newType, value))
  }

  return (
    <div className="group border-b border-neutral-100 dark:border-neutral-800 last:border-b-0">
      <div className="flex items-center gap-2 py-1.5">
        <button
          type="button"
          onClick={() => expandable && setExpanded(!expanded)}
          className={'w-5 text-xs text-neutral-500 ' + (expandable ? 'cursor-pointer' : 'cursor-default opacity-0')}
          aria-label={expanded ? 'collapse' : 'expand'}
        >
          {expandable ? (expanded ? '▼' : '▶') : '·'}
        </button>
        <input
          key={fieldKey}
          type="text"
          className={input + ' w-40 font-medium'}
          defaultValue={fieldKey}
          onBlur={(e) => {
            const v = e.target.value.trim()
            if (v && v !== fieldKey) onRename(v)
            else e.target.value = fieldKey
          }}
        />
        <span className="text-neutral-400">:</span>
        <div className="flex-1 min-w-0">
          {isText ? (
            <span className="text-sm text-neutral-500 italic">
              text ({count} char{count === 1 ? '' : 's'})
            </span>
          ) : isComplex ? (
            <span className="text-sm text-neutral-500 italic">
              {t} ({count} {t === 'array' ? 'item' : 'field'}{count === 1 ? '' : 's'})
            </span>
          ) : (
            <Primitive value={value} onChange={onValueChange} />
          )}
        </div>
        <TypeSelect value={displayedType} onChange={handleTypeChange} allowRelation allowText />
        <button
          type="button"
          className={btn + ' text-red-600 dark:text-red-400 opacity-60 group-hover:opacity-100'}
          onClick={confirmDelete}
          title="delete field"
        >
          🗑
        </button>
      </div>
      {isText && expanded && (
        <div className="pl-7 pb-2 border-l-2 border-neutral-200 dark:border-neutral-800 ml-2">
          <textarea
            className={input + ' w-full resize-y leading-relaxed'}
            rows={6}
            value={value}
            onChange={(e) => onValueChange(e.target.value)}
            placeholder="Markdown-formatted text…"
          />
        </div>
      )}
      {isComplex && expanded && (
        <div className="pl-7 pb-2 border-l-2 border-neutral-200 dark:border-neutral-800 ml-2">
          <JsonNode value={value} onChange={onValueChange} />
        </div>
      )}
    </div>
  )
}

function RelationField({ fieldKey, refs, relation, ownerSection, ownerId, onRename, onValueChange, onRemove }) {
  const [expanded, setExpanded] = useState(true)
  const safe = Array.isArray(refs) ? refs : []
  const count = safe.length

  const confirmDelete = () => {
    if (window.confirm(`Delete field "${fieldKey}"?`)) onRemove()
  }

  return (
    <div className="group border-b border-neutral-100 dark:border-neutral-800 last:border-b-0">
      <div className="flex items-center gap-2 py-1.5">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="w-5 text-xs text-neutral-500 cursor-pointer"
        >
          {expanded ? '▼' : '▶'}
        </button>
        <input
          key={fieldKey}
          type="text"
          className={input + ' w-40 font-medium'}
          defaultValue={fieldKey}
          onBlur={(e) => {
            const v = e.target.value.trim()
            if (v && v !== fieldKey) onRename(v)
            else e.target.value = fieldKey
          }}
        />
        <span className="text-neutral-400">:</span>
        <div className="flex-1 min-w-0">
          <span className="text-sm italic text-neutral-500">
            → {relation.to} ({count})
          </span>
        </div>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 font-medium uppercase tracking-wide">
          rel
        </span>
        <button
          type="button"
          className={btn + ' text-red-600 dark:text-red-400 opacity-60 group-hover:opacity-100'}
          onClick={confirmDelete}
          title="delete field"
        >
          🗑
        </button>
      </div>
      {expanded && (
        <div className="pl-7 pb-2 border-l-2 border-neutral-200 dark:border-neutral-800 ml-2">
          <RelationEditor
            refs={safe}
            onChange={onValueChange}
            relation={relation}
            ownerSection={ownerSection}
            ownerId={ownerId}
            relationField={fieldKey}
          />
        </div>
      )}
    </div>
  )
}

function RelationEditor({ refs, onChange, relation, ownerSection, ownerId, relationField }) {
  const ctx = useContext(DataContext)
  const data = ctx?.data || {}
  const setData = ctx?.setData
  const preset = ctx?.preset || {}
  const targetSection = relation.to
  const inverseField = getInverseField(relation, relationField)
  const section = Array.isArray(data[targetSection]) ? data[targetSection] : []
  const targetPrimary = sectionPrimaryField(preset, targetSection)

  const normalized = refs.map((r) => (typeof r === 'string' ? { ref: r, note: '' } : r || {}))
  const usedIds = new Set(normalized.map((r) => r.ref).filter(Boolean))
  const available = section.filter((it) => it && it.id && it.id !== ownerId && !usedIds.has(it.id))
  const lookup = (id) => section.find((it) => it && it.id === id)

  // Helper: update one item in next[sectionName] keyed by id, in-place via map.
  // Reads from `next` so chained calls within the same setData callback compose.
  const updateItem = (next, sectionName, itemId, updater) => {
    if (!sectionName || !itemId) return
    const arr = Array.isArray(next[sectionName]) ? next[sectionName] : null
    if (!arr) return
    next[sectionName] = arr.map((it) => (it && it.id === itemId ? updater(it) : it))
  }

  const addExisting = (id) => {
    if (!inverseField || !setData) {
      onChange([...normalized, { ref: id, note: '' }])
      return
    }
    setData((prev) => {
      const next = { ...prev }
      // Forward ref on owner
      updateItem(next, ownerSection, ownerId, (item) => {
        const cur = Array.isArray(item[relationField]) ? item[relationField] : []
        if (cur.some((r) => (typeof r === 'string' ? r : r && r.ref) === id)) return item
        return { ...item, [relationField]: [...cur, { ref: id, note: '' }] }
      })
      // Back-ref on target
      updateItem(next, targetSection, id, (item) => {
        const cur = Array.isArray(item[inverseField]) ? item[inverseField] : []
        if (cur.some((r) => (typeof r === 'string' ? r : r && r.ref) === ownerId)) return item
        return { ...item, [inverseField]: [...cur, { ref: ownerId, note: '' }] }
      })
      return next
    })
  }

  const removeAt = (i) => {
    const removed = normalized[i]
    if (!removed) return
    const name = displayName(lookup(removed.ref), targetPrimary)
    const msg = inverseField
      ? `Remove ${name} from ${relationField}? This also removes you from their ${inverseField}.`
      : `Remove ${name} from ${relationField}?`
    if (!window.confirm(msg)) return
    if (!inverseField || !setData) {
      onChange(normalized.filter((_, j) => j !== i))
      return
    }
    const removedId = removed.ref
    setData((prev) => {
      const next = { ...prev }
      // Drop the i-th from owner's relationField
      updateItem(next, ownerSection, ownerId, (item) => {
        const cur = Array.isArray(item[relationField]) ? item[relationField] : []
        return { ...item, [relationField]: cur.filter((_, j) => j !== i) }
      })
      // Drop all back-refs to ownerId from target's inverseField
      if (removedId) {
        updateItem(next, targetSection, removedId, (item) => {
          const cur = Array.isArray(item[inverseField]) ? item[inverseField] : []
          return {
            ...item,
            [inverseField]: cur.filter((r) => {
              const id = typeof r === 'string' ? r : r && r.ref
              return id !== ownerId
            }),
          }
        })
      }
      return next
    })
  }

  const setNoteAt = (i, note) => {
    const next = [...normalized]
    next[i] = { ...next[i], note }
    onChange(next)
  }

  const createNewAndLink = () => {
    const kindLabel = singular(targetSection)
    const name = window.prompt(`${targetPrimary} for new ${kindLabel}:`, '')
    if (name === null) return
    const trimmed = name.trim()
    if (!trimmed) return
    const newId = genId()
    const newItem = { id: newId, [targetPrimary]: trimmed }
    if (inverseField && ownerId) {
      newItem[inverseField] = [{ ref: ownerId, note: '' }]
    }

    if (!setData) return
    setData((prev) => {
      const prevTarget = Array.isArray(prev[targetSection]) ? prev[targetSection] : []
      const next = { ...prev, [targetSection]: [...prevTarget, newItem] }
      // Add forward ref on owner
      updateItem(next, ownerSection, ownerId, (item) => {
        const cur = Array.isArray(item[relationField]) ? item[relationField] : []
        return { ...item, [relationField]: [...cur, { ref: newId, note: '' }] }
      })
      return next
    })
  }

  const handleSelect = (val) => {
    if (!val) return
    if (val === '__new__') createNewAndLink()
    else addExisting(val)
  }

  return (
    <div className="flex flex-col gap-2 py-2">
      {normalized.length === 0 && (
        <div className="text-sm italic text-neutral-500">no {relationField} yet</div>
      )}
      {normalized.map((r, i) => {
        const it = lookup(r.ref)
        return (
          <div key={i} className="flex items-center gap-2 group/rel">
            <span
              className={
                'text-sm font-medium min-w-32 truncate ' +
                (it ? '' : 'text-red-500 italic')
              }
              title={r.ref}
            >
              {displayName(it, targetPrimary)}
            </span>
            <input
              type="text"
              className={input + ' flex-1'}
              value={r.note || ''}
              onChange={(e) => setNoteAt(i, e.target.value)}
              placeholder="note (optional)"
            />
            <button
              type="button"
              className={btn + ' text-red-600 dark:text-red-400 opacity-60 group-hover/rel:opacity-100'}
              onClick={() => removeAt(i)}
              title="remove relation"
            >
              🗑
            </button>
          </div>
        )
      })}
      <div className="flex items-center gap-2 pt-1">
        <select
          className={input}
          value=""
          onChange={(e) => {
            handleSelect(e.target.value)
            e.target.value = ''
          }}
        >
          <option value="">+ add {relationField}…</option>
          {available.length > 0 && (
            <optgroup label={`existing ${targetSection}`}>
              {available.map((it) => (
                <option key={it.id} value={it.id}>{displayName(it, targetPrimary)}</option>
              ))}
            </optgroup>
          )}
          <option value="__new__">+ create new {singular(targetSection)}…</option>
        </select>
      </div>
    </div>
  )
}

function ObjectEditor({ value, onChange, suggestedFields, relations, ownerSection }) {
  const [newKey, setNewKey] = useState('')
  const rawEntries = Object.entries(value)
  const entries = rawEntries.filter(([k]) => !HIDDEN_FIELDS.has(k))
  const relationMap = relations || {}
  const ownerId = value && value.id

  const setField = (k, v) => onChange({ ...value, [k]: v })
  const renameField = (oldK, newK) => {
    if (!newK || newK === oldK || newK in value) return
    const next = {}
    for (const [k, v] of rawEntries) next[k === oldK ? newK : k] = v
    onChange(next)
  }
  const removeField = (k) => {
    const next = { ...value }
    delete next[k]
    onChange(next)
  }
  const addField = (k, v = '') => {
    if (!k || k in value) return
    onChange({ ...value, [k]: v })
  }

  const fieldSuggestions = (suggestedFields || []).filter(
    (s) => !(s in value) && !(s in relationMap),
  )
  const relationSuggestions = Object.keys(relationMap).filter((r) => !(r in value))

  return (
    <div className="flex flex-col">
      {entries.length === 0 && (
        <div className="text-sm italic text-neutral-500 py-2">empty object</div>
      )}
      {entries.map(([k, v]) => {
        if (k in relationMap) {
          return (
            <RelationField
              key={k}
              fieldKey={k}
              refs={v}
              relation={relationMap[k]}
              ownerSection={ownerSection}
              ownerId={ownerId}
              onRename={(nk) => renameField(k, nk)}
              onValueChange={(nv) => setField(k, nv)}
              onRemove={() => removeField(k)}
            />
          )
        }
        return (
          <Field
            key={k}
            fieldKey={k}
            value={v}
            ownerSection={ownerSection}
            onRename={(nk) => renameField(k, nk)}
            onValueChange={(nv) => setField(k, nv)}
            onRemove={() => removeField(k)}
          />
        )
      })}

      <div className="flex items-center gap-2 pt-3">
        <input
          type="text"
          className={input}
          placeholder="new field name"
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && newKey.trim()) {
              addField(newKey.trim())
              setNewKey('')
            }
          }}
        />
        <button
          className={btn}
          onClick={() => {
            if (newKey.trim()) {
              addField(newKey.trim())
              setNewKey('')
            }
          }}
          disabled={!newKey.trim()}
        >
          + add field
        </button>
      </div>

      {(fieldSuggestions.length > 0 || relationSuggestions.length > 0) && (
        <>
          <hr className="my-5 border-neutral-200 dark:border-neutral-800" />
          <div className="text-xs uppercase tracking-wide text-neutral-500 mb-2">
            Suggested fields
          </div>
          <div className="flex flex-wrap gap-2">
            {fieldSuggestions.map((s) => (
              <button key={s} className={btn} onClick={() => addField(s, '')}>
                + {s}
              </button>
            ))}
            {relationSuggestions.map((s) => (
              <button key={s} className={btn} onClick={() => addField(s, [])}>
                + {s} <span className="text-[10px] opacity-60 ml-1">rel</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function ArrayEditor({ value, onChange, suggestedFields, relations, ownerSection }) {
  const ctx = useContext(DataContext)
  const primaryField = (suggestedFields && suggestedFields[0]) || 'name'
  const [expandedId, setExpandedId] = useState(null)
  const [dragFromIdx, setDragFromIdx] = useState(null)
  const [dragOverIdx, setDragOverIdx] = useState(null)
  const isTopLevel = !!(ctx && ownerSection && ctx.data && ctx.data[ownerSection] === value)

  const newItemDefault = () => {
    if (value.length > 0) return defaultForType(typeOf(value[0]))
    return suggestedFields && suggestedFields.length ? {} : ''
  }

  function itemLabel(v, i) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const preferred = v[primaryField] || v.name || v['first name'] || v.title
      if (preferred) return `${i}: ${preferred}`
      return `${i}: <unnamed>`
    }
    if (typeof v === 'string' && v) return `${i}: ${v.slice(0, 40)}`
    return `${i}: <${typeOf(v)}>`
  }

  const addItem = () => {
    const def = newItemDefault()
    const isObjectItem = def !== null && typeof def === 'object' && !Array.isArray(def)
    if (isObjectItem) {
      const name = window.prompt(`${primaryField}:`, '')
      if (name === null) return
      const trimmed = name.trim()
      const newId = genId()
      const newItem = {
        id: newId,
        ...(trimmed ? { [primaryField]: trimmed } : {}),
      }
      onChange([...value, newItem])
      setExpandedId(newId)
    } else {
      onChange([...value, def])
    }
  }
  const removeItem = (i) => {
    const item = value[i]
    const label = itemLabel(item, i)
    if (!window.confirm(`Delete ${label}?`)) return
    const removedId =
      item && typeof item === 'object' && !Array.isArray(item) ? item.id : null
    if (removedId && isTopLevel && ctx.setData) {
      ctx.setData((prev) => {
        const prevSection = Array.isArray(prev[ownerSection]) ? prev[ownerSection] : []
        const filtered = prevSection.filter((it) => !it || it.id !== removedId)
        const updated = { ...prev, [ownerSection]: filtered }
        return scrubReferences(updated, ctx.preset, removedId)
      })
    } else {
      onChange(value.filter((_, j) => j !== i))
    }
    if (expandedId && removedId === expandedId) setExpandedId(null)
  }
  const setItem = (i, v) => {
    const next = [...value]
    next[i] = v
    onChange(next)
  }
  const renamePrimary = (i, newName) => {
    const item = value[i]
    if (!item || typeof item !== 'object' || Array.isArray(item)) return
    setItem(i, { ...item, [primaryField]: newName })
  }

  const handleDragStart = (e, i) => {
    setDragFromIdx(i)
    e.dataTransfer.effectAllowed = 'move'
    try { e.dataTransfer.setData('text/plain', String(i)) } catch {}
  }
  const handleDragOver = (e, i) => {
    if (dragFromIdx === null) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOverIdx !== i) setDragOverIdx(i)
  }
  const handleDrop = (e, toIdx) => {
    e.preventDefault()
    const fromIdx = dragFromIdx
    setDragFromIdx(null)
    setDragOverIdx(null)
    if (fromIdx === null || fromIdx === toIdx) return
    const next = [...value]
    const [moved] = next.splice(fromIdx, 1)
    const targetIdx = toIdx > fromIdx ? toIdx - 1 : toIdx
    next.splice(targetIdx, 0, moved)
    onChange(next)
  }
  const handleDragEnd = () => {
    setDragFromIdx(null)
    setDragOverIdx(null)
  }

  const canReorder = value.length > 1

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <span className="text-sm text-neutral-600 dark:text-neutral-400">
          {value.length} item{value.length === 1 ? '' : 's'}
        </span>
        <button className={btn} onClick={addItem}>+ add item</button>
      </div>

      {value.length === 0 && (
        <div className="text-sm italic text-neutral-500 py-2">empty list</div>
      )}

      <div
        className="flex flex-col"
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragOverIdx(null)
        }}
      >
        {value.map((item, i) => {
          const isObj = item && typeof item === 'object' && !Array.isArray(item)
          const id = isObj ? item.id : null
          const expanded = isObj && id && expandedId === id
          const isDragging = dragFromIdx === i
          const showIndicator = dragOverIdx === i && dragFromIdx !== null && dragFromIdx !== i
          const itemType = typeOf(item)

          return (
            <div
              key={id || `idx_${i}`}
              onDragOver={(e) => handleDragOver(e, i)}
              onDrop={(e) => handleDrop(e, i)}
              className={
                'group border-b border-neutral-200 dark:border-neutral-800 transition-colors ' +
                (isDragging ? 'opacity-40 ' : '') +
                (showIndicator ? 'border-t-2 border-t-blue-500 ' : '')
              }
            >
              <div className="flex items-center gap-2 py-1.5">
                <span
                  draggable={canReorder}
                  onDragStart={(e) => handleDragStart(e, i)}
                  onDragEnd={handleDragEnd}
                  className={
                    'text-neutral-400 select-none px-1 ' +
                    (canReorder
                      ? 'hover:text-neutral-600 dark:hover:text-neutral-300 cursor-grab active:cursor-grabbing'
                      : 'opacity-30 cursor-default')
                  }
                  title={canReorder ? 'drag to reorder' : ''}
                >
                  ⋮⋮
                </span>
                {isObj ? (
                  <button
                    type="button"
                    className="flex-1 flex items-center gap-2 text-left min-w-0 hover:text-blue-600 dark:hover:text-blue-400"
                    onClick={() => id && setExpandedId(expanded ? null : id)}
                  >
                    <span className="w-4 text-xs text-neutral-500">{expanded ? '▼' : '▶'}</span>
                    <span className="font-medium truncate">{itemLabel(item, i)}</span>
                  </button>
                ) : (
                  <div className="flex-1 flex items-center gap-2 min-w-0">
                    <span className="w-4 text-xs text-neutral-500">·</span>
                    <span className="text-xs text-neutral-500 w-6 shrink-0">{i}</span>
                    <div className="flex-1 min-w-0">
                      <Primitive value={item} onChange={(nv) => setItem(i, nv)} />
                    </div>
                  </div>
                )}
                <TypeSelect
                  value={itemType}
                  onChange={(nt) => setItem(i, convertValue(itemType, nt, item))}
                />
                <button
                  type="button"
                  className={btn + ' text-red-600 dark:text-red-400 opacity-0 group-hover:opacity-100'}
                  onClick={() => removeItem(i)}
                  title="delete item"
                >
                  🗑
                </button>
              </div>
              {expanded && (
                <div className="pl-7 pb-3 border-l-2 border-neutral-200 dark:border-neutral-800 ml-2 mb-2">
                  <div className="flex items-center gap-2 mb-3">
                    <label className="text-xs uppercase tracking-wide text-neutral-500 w-24 shrink-0">
                      {primaryField}
                    </label>
                    <input
                      type="text"
                      className={input + ' flex-1'}
                      value={item[primaryField] ?? ''}
                      onChange={(e) => renamePrimary(i, e.target.value)}
                      placeholder="(unnamed)"
                    />
                  </div>
                  <JsonNode
                    value={item}
                    onChange={(nv) => setItem(i, nv)}
                    suggestedFields={suggestedFields}
                    relations={relations}
                    ownerSection={ownerSection}
                  />
                </div>
              )}
            </div>
          )
        })}
        {dragFromIdx !== null && (
          <div
            onDragOver={(e) => handleDragOver(e, value.length)}
            onDrop={(e) => handleDrop(e, value.length)}
            className={
              'h-6 transition-colors ' +
              (dragOverIdx === value.length ? 'border-t-2 border-t-blue-500' : '')
            }
          />
        )}
      </div>
    </div>
  )
}

export default function JsonNode({ value, onChange, suggestedFields, relations, ownerSection }) {
  const t = typeOf(value)
  if (t === 'object')
    return (
      <ObjectEditor
        value={value}
        onChange={onChange}
        suggestedFields={suggestedFields}
        relations={relations}
        ownerSection={ownerSection}
      />
    )
  if (t === 'array')
    return (
      <ArrayEditor
        value={value}
        onChange={onChange}
        suggestedFields={suggestedFields}
        relations={relations}
        ownerSection={ownerSection}
      />
    )
  return <Primitive value={value} onChange={onChange} />
}
