import { Fragment, useMemo, useState } from 'react'
import { ArrowLeft, Eye, Hash, Link2, Pencil, Pin, Plus, Search, Trash2 } from 'lucide-react'
import { useStore, type Note } from '../store'
import { go } from '../lib/nav'
import { Empty } from '../components/bits'
import { PageHelp } from '../components/Tour'
import { deleteNote } from '../lib/undo'

const TAG_RE = /(^|\s)#([\p{L}\p{N}_-]+)/gu
const LINK_RE = /\[\[([^\]]+)\]\]/g

export function tagsOf(body: string): string[] {
  return [...new Set([...body.matchAll(TAG_RE)].map((m) => m[2].toLowerCase()))]
}
export function linksOf(body: string): string[] {
  return [...new Set([...body.matchAll(LINK_RE)].map((m) => m[1].trim().toLowerCase()))]
}

/** Tiny, safe inline renderer: **bold**, *italic*, `code`, [[wiki links]], #tags, urls. No innerHTML. */
function Inline({ text, onLink, onTag }: { text: string; onLink: (t: string) => void; onTag: (t: string) => void }) {
  const parts: React.ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[\[[^\]]+\]\]|(?:^|(?<=\s))#[\p{L}\p{N}_-]+|https?:\/\/\S+)/gu
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const tok = m[0]
    if (tok.startsWith('**')) parts.push(<strong key={k++}>{tok.slice(2, -2)}</strong>)
    else if (tok.startsWith('`')) parts.push(<code key={k++}>{tok.slice(1, -1)}</code>)
    else if (tok.startsWith('[[')) {
      const t = tok.slice(2, -2)
      parts.push(
        <button key={k++} className="wikilink" onClick={() => onLink(t)}>
          {t}
        </button>,
      )
    } else if (tok.startsWith('#')) {
      parts.push(
        <button key={k++} className="tag" onClick={() => onTag(tok.slice(1).toLowerCase())}>
          {tok}
        </button>,
      )
    } else if (tok.startsWith('http')) {
      parts.push(
        <a key={k++} href={tok} target="_blank" rel="noreferrer noopener">
          {tok}
        </a>,
      )
    } else parts.push(<em key={k++}>{tok.slice(1, -1)}</em>)
    last = m.index + tok.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}

function Rendered({ body, onLink, onTag, onToggle }: { body: string; onLink: (t: string) => void; onTag: (t: string) => void; onToggle: (line: number) => void }) {
  const lines = body.split('\n')
  return (
    <div className="md">
      {lines.map((line, i) => {
        const inl = (t: string) => <Inline text={t} onLink={onLink} onTag={onTag} />
        let m: RegExpMatchArray | null
        if ((m = line.match(/^(#{1,3})\s+(.*)/))) {
          const H = (`h${m[1].length + 1}`) as 'h2' | 'h3' | 'h4'
          return <H key={i}>{inl(m[2])}</H>
        }
        if ((m = line.match(/^\s*[-*] \[( |x)\] (.*)/i)))
          return (
            <label key={i} className={`md-check ${m[1] !== ' ' ? 'done' : ''}`}>
              <input type="checkbox" checked={m[1] !== ' '} onChange={() => onToggle(i)} /> <span>{inl(m[2])}</span>
            </label>
          )
        if ((m = line.match(/^\s*[-*] (.*)/)))
          return (
            <div key={i} className="md-li">
              <span className="bullet">•</span> <span>{inl(m[1])}</span>
            </div>
          )
        if ((m = line.match(/^> (.*)/))) return <blockquote key={i}>{inl(m[1])}</blockquote>
        if (!line.trim()) return <div key={i} className="md-gap" />
        return <p key={i}>{inl(line)}</p>
      })}
    </div>
  )
}

function Editor({ note }: { note: Note }) {
  const notes = useStore((s) => s.notes)
  const { updateNote, addNote } = useStore()
  const [mode, setMode] = useState<'edit' | 'view'>(note.body ? 'view' : 'edit')

  const backlinks = notes.filter((n) => n.id !== note.id && note.title && linksOf(n.body).includes(note.title.trim().toLowerCase()))

  const openLink = (title: string) => {
    const found = notes.find((n) => n.title.trim().toLowerCase() === title.trim().toLowerCase())
    go('notes', found ? found.id : addNote({ title: title.trim() }))
  }

  const toggleLine = (idx: number) => {
    const lines = note.body.split('\n')
    lines[idx] = lines[idx].replace(/\[( |x)\]/i, (_, c) => (c === ' ' ? '[x]' : '[ ]'))
    updateNote(note.id, { body: lines.join('\n') })
  }

  return (
    <div className="page note-page">
      <header className="page-head">
        <div className="row gap">
          <button className="icon-btn" onClick={() => go('notes')} aria-label="All notes">
            <ArrowLeft size={20} />
          </button>
          <p className="eyebrow">Note · edited {new Date(note.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
        </div>
        <div className="row gap">
          <button className={`icon-btn ${note.pinned ? 'starred' : ''}`} onClick={() => updateNote(note.id, { pinned: !note.pinned })} aria-label="Pin" aria-pressed={note.pinned} title="Pin">
            <Pin size={18} />
          </button>
          <button className="btn btn-sm" onClick={() => setMode(mode === 'edit' ? 'view' : 'edit')}>
            {mode === 'edit' ? (
              <>
                <Eye size={15} /> Read
              </>
            ) : (
              <>
                <Pencil size={15} /> Edit
              </>
            )}
          </button>
          <button
            className="icon-btn"
            aria-label="Delete note"
            onClick={() => {
              go('notes')
              deleteNote(note.id)
            }}
          >
            <Trash2 size={18} />
          </button>
        </div>
      </header>
      <input className="note-title" aria-label="Note title" value={note.title} placeholder="Untitled" onChange={(e) => updateNote(note.id, { title: e.target.value })} />
      {mode === 'edit' ? (
        <>
          <textarea
            className="note-body"
            aria-label="Note"
            autoFocus={!!note.title}
            value={note.body}
            onChange={(e) => updateNote(note.id, { body: e.target.value })}
            placeholder={'Write freely.\n\n# Heading   - bullet   - [ ] checkbox   **bold**\nLink notes with [[Note title]] · tag with #idea'}
          />
          <p className="muted small">Saves as you type.</p>
        </>
      ) : (
        <div className="note-read" onDoubleClick={() => setMode('edit')}>
          {note.body ? (
            <Rendered body={note.body} onLink={openLink} onTag={(t) => go('notes', `tag:${t}`)} onToggle={toggleLine} />
          ) : (
            <p className="muted">Empty. Double-click to write.</p>
          )}
        </div>
      )}
      {backlinks.length > 0 && (
        <section className="backlinks">
          <h3>
            <Link2 size={15} /> Linked from
          </h3>
          {backlinks.map((b) => (
            <a key={b.id} href={`#/notes/${b.id}`}>
              {b.title || 'Untitled'}
            </a>
          ))}
        </section>
      )}
    </div>
  )
}

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export function Notes({ id }: { id?: string }) {
  const notes = useStore((s) => s.notes)
  const addNote = useStore((s) => s.addNote)
  const [q, setQ] = useState('')
  const tagFilter = id?.startsWith('tag:') ? safeDecode(id.slice(4)).toLowerCase() : null
  const note = id && !tagFilter ? notes.find((n) => n.id === id) : undefined

  const allTags = useMemo(() => {
    const c = new Map<string, number>()
    notes.forEach((n) => tagsOf(n.body).forEach((t) => c.set(t, (c.get(t) ?? 0) + 1)))
    return [...c.entries()].sort((a, b) => b[1] - a[1])
  }, [notes])

  if (note) return <Editor key={note.id} note={note} />

  const lq = q.toLowerCase()
  const list = notes
    .filter((n) => !tagFilter || tagsOf(n.body).includes(tagFilter))
    .filter((n) => !lq || n.title.toLowerCase().includes(lq) || n.body.toLowerCase().includes(lq))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)

  return (
    <div className="page">
      <header className="page-head" data-tour="notes">
        <div>
          <p className="eyebrow">Your second brain</p>
          <div className="title-row">
            <h1>Notes</h1>
            <PageHelp view="notes" name="Notes" />
          </div>
        </div>
        <button className="btn btn-primary" onClick={() => go('notes', addNote())}>
          <Plus size={16} /> New note
        </button>
      </header>
      <div className="search">
        <Search size={17} aria-hidden="true" />
        <input aria-label="Search notes" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search everything you’ve written…" />
      </div>
      {allTags.length > 0 && (
        <div className="row gap wrap tags-row">
          {tagFilter && (
            <button className="pill on" onClick={() => go('notes')}>
              #{tagFilter} ✕
            </button>
          )}
          {allTags
            .filter(([t]) => t !== tagFilter)
            .map(([t, n]) => (
              <button key={t} className="pill" onClick={() => go('notes', `tag:${t}`)}>
                <Hash size={12} />
                {t} <small>{n}</small>
              </button>
            ))}
        </div>
      )}
      {list.length === 0 ? (
        <Empty emoji="🧠" title={q || tagFilter ? 'No matches' : 'Nothing here yet'}>
          Notes are for anything worth keeping: ideas, meeting notes, how-tos, “how my brain works”.
        </Empty>
      ) : (
        <div className="note-grid">
          {list.map((n) => {
            const preview = n.body.split('\n').filter((l) => l.trim()).slice(0, 3)
            return (
              <a key={n.id} href={`#/notes/${n.id}`} className="note-card">
                <h3>
                  {n.pinned && <Pin size={14} className="accent" />} {n.title || 'Untitled'}
                </h3>
                <div className="muted small">
                  {preview.map((l, i) => (
                    <Fragment key={i}>
                      {l.replace(/[#*`[\]]/g, '').slice(0, 90)}
                      <br />
                    </Fragment>
                  ))}
                </div>
                <div className="row gap wrap">
                  {tagsOf(n.body)
                    .slice(0, 3)
                    .map((t) => (
                      <span key={t} className="tag-static">
                        #{t}
                      </span>
                    ))}
                </div>
              </a>
            )
          })}
        </div>
      )}
    </div>
  )
}
