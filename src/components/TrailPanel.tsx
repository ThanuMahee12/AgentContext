import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { keys } from '../lib/queryClient'
import { kinds } from '../lib/sections'
import { neighbourhood, type Trail } from '../lib/supabase'

/**
 * The signed-in extra on a document page: the merge requests and tickets it
 * touches, and the sessions that worked on them.
 *
 * Its own module, loaded lazily, so the Supabase client never reaches a
 * signed-out reader's download - the public page has no use for it.
 */
export default function TrailPanel({ collection, id }: { collection: string; id: string }) {
  const { data, isPending, error } = useQuery({
    queryKey: keys.trail(collection, id),
    queryFn: (): Promise<Trail> => neighbourhood(collection, id),
  })

  if (isPending) return null
  if (error) {
    return <p className="trail-note">Could not load linked sessions: {(error as Error).message}</p>
  }

  const sessions = [
    ...new Set(data.records.filter((r) => r.kind === 'sessions').map((r) => r.id)),
  ].filter((sid) => !sid.startsWith('agent-'))
  const docs = data.records.filter((r) => r.kind !== 'sessions' && r.kind !== collection)
  if (!data.refs.length && !sessions.length && !docs.length) return null

  const byCollection = new Map(kinds.map((k) => [k.collection, k]))

  return (
    <aside className="connections trail" aria-label="Signed-in links">
      {data.refs.length > 0 && (
        <section>
          <h2>Merge requests and tickets</h2>
          <ul>
            {data.refs.map((r) => (
              <li key={r.id}>
                <span className="src" data-source={r.system}>
                  {r.system} {r.kind}
                </span>
                {r.url ? (
                  <a href={r.url} target="_blank" rel="noreferrer noopener">
                    {r.external_id}
                  </a>
                ) : (
                  <span>{r.external_id}</span>
                )}
                {r.rel && r.rel !== 'touches' && <span className="rel">{r.rel}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {docs.length > 0 && (
        <section>
          <h2>Also linked</h2>
          <ul>
            {docs.map((d) => {
              const k = byCollection.get(d.kind)
              return (
                <li key={`${d.kind}/${d.id}`}>
                  <span className="src">{k?.label ?? d.kind}</span>
                  {k ? <Link to={`${k.path}/${d.id}`}>{d.id}</Link> : <span>{d.id}</span>}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {sessions.length > 0 && (
        <section>
          {/* Subagent transcripts are left out: each is reachable from its
              parent session, and listed here they outnumber the real ones. */}
          <h2>Sessions ({sessions.length})</h2>
          <ul>
            {sessions.map((sid) => (
              <li key={sid}>
                <span className="src">session</span>
                <Link to={`/admin?session=${encodeURIComponent(sid)}`}>{sid.slice(0, 8)}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  )
}
