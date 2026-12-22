import { Fragment, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Combobox,
  ComboboxInput,
  ComboboxOption,
  ComboboxOptions,
  Dialog,
  DialogPanel,
} from '@headlessui/react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { FiCornerDownLeft, FiFileText, FiSearch, FiTerminal } from 'react-icons/fi'

import { isCollaborator, isMember, useAuth } from '../lib/auth'
import { formatDate } from '../lib/format'
import { useArchive } from '../lib/queries'
import { highlight, searchDocs, searchSessions, terms, type Hit } from '../lib/search'
import { kinds } from '../lib/sections'
import { useContent } from '../lib/useContent'
import { useAppDispatch, useAppSelector } from '../store'
import { setPaletteOpen } from '../store/uiSlice'

/** Per group, so one prolific kind cannot push every other off the list. */
const PER_GROUP = 6

/**
 * Keyword search over everything a member can read, from anywhere: Ctrl+K or
 * Cmd+K, or the search button in either sidebar.
 *
 * Mounted once, above both shells. Documents are already in memory for every
 * member; sessions are fetched only when a collaborator actually opens the
 * palette, because the archive is the heaviest read the app makes.
 */
export default function CommandPalette() {
  const dispatch = useAppDispatch()
  const open = useAppSelector((s) => s.ui.paletteOpen)
  const { role } = useAuth()
  const navigate = useNavigate()
  const still = useReducedMotion()
  const [query, setQuery] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        dispatch(setPaletteOpen(!open))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, dispatch])

  const { content } = useContent()
  const archive = useArchive({ enabled: open && isCollaborator(role) })

  const docs = useMemo(
    () => kinds.flatMap((k) => content[k.id].map((d) => ({ ...d, kindMeta: k }))),
    [content],
  )

  const groups = useMemo(() => {
    const hits = [
      ...searchDocs(docs, query),
      ...(isCollaborator(role) ? searchSessions(archive.data?.sessions ?? [], query) : []),
    ]
    const by = new Map<string, Hit[]>()
    for (const h of hits) by.set(h.group, [...(by.get(h.group) ?? []), h])
    // Groups ordered by their best hit, so the most relevant kind leads.
    return [...by.entries()]
      .map(([group, items]) => ({ group, items: items.slice(0, PER_GROUP), best: items[0].score }))
      .sort((a, b) => b.best - a.best)
  }, [docs, archive.data, query, role])

  const ts = terms(query)
  const close = () => {
    dispatch(setPaletteOpen(false))
    setQuery('')
  }
  const go = (hit: Hit | null) => {
    if (!hit) return
    close()
    navigate(hit.href)
  }

  if (!isMember(role)) return null

  return (
    <AnimatePresence>
      {open && (
        <Dialog static open onClose={close} className="relative z-50">
          <motion.div
            className="palettebackdrop"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: still ? 0 : 0.15 }}
          />
          <div className="palettewrap">
            <motion.div
              className="palette"
              initial={still ? false : { opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={still ? undefined : { opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.16, ease: [0.2, 0.7, 0.3, 1] }}
            >
              <DialogPanel className="palettepanel">
                <Combobox<Hit | null> value={null} onChange={go}>
                  <div className="paletteinput">
                    <FiSearch aria-hidden />
                    <ComboboxInput
                      autoFocus
                      placeholder={
                        isCollaborator(role)
                          ? 'Search documents and sessions…'
                          : 'Search documents…'
                      }
                      onChange={(e) => setQuery(e.target.value)}
                      value={query}
                      aria-label="Search"
                    />
                    <kbd>Esc</kbd>
                  </div>

                  {ts.length === 0 ? (
                    <p className="palettehint">
                      Type a keyword. Every word must match; titles rank first, then tags, then
                      descriptions and text.
                    </p>
                  ) : groups.length === 0 ? (
                    <p className="palettehint">
                      {archive.isFetching ? 'Searching sessions…' : `No results for “${query}”.`}
                    </p>
                  ) : (
                    <ComboboxOptions static className="paletteresults">
                      {groups.map((g) => (
                        <Fragment key={g.group}>
                          <li role="presentation" className="palettegroup">
                            {g.group}
                          </li>
                          {g.items.map((h) => (
                            <ComboboxOption key={h.key} value={h} className="paletteitem">
                              <span className="icon" aria-hidden>
                                {h.group === 'Sessions' ? <FiTerminal /> : <FiFileText />}
                              </span>
                              <span className="text">
                                <span className="t">
                                  <Marked text={h.title} ts={ts} />
                                </span>
                                {h.snippet && (
                                  <span className="s">
                                    <Marked text={h.snippet} ts={ts} />
                                  </span>
                                )}
                              </span>
                              {h.date && (
                                <time className="date" dateTime={h.date}>
                                  {formatDate(h.date.slice(0, 10))}
                                </time>
                              )}
                              <FiCornerDownLeft className="enter" aria-hidden />
                            </ComboboxOption>
                          ))}
                        </Fragment>
                      ))}
                    </ComboboxOptions>
                  )}

                  <div className="palettefoot">
                    <span>
                      <kbd>↑</kbd>
                      <kbd>↓</kbd> to move
                    </span>
                    <span>
                      <kbd>↵</kbd> to open
                    </span>
                    <span>
                      <kbd>Ctrl</kbd>
                      <kbd>K</kbd> anywhere
                    </span>
                  </div>
                </Combobox>
              </DialogPanel>
            </motion.div>
          </div>
        </Dialog>
      )}
    </AnimatePresence>
  )
}

function Marked({ text, ts }: { text: string; ts: string[] }) {
  return <>{highlight(text, ts).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}</>
}

/** The way into the palette for anyone who does not know the shortcut. */
export function SearchButton() {
  const dispatch = useAppDispatch()
  const mac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform)
  return (
    <button type="button" className="searchbutton" onClick={() => dispatch(setPaletteOpen(true))}>
      <FiSearch aria-hidden />
      <span>Search</span>
      <kbd>{mac ? '⌘' : 'Ctrl'} K</kbd>
    </button>
  )
}
