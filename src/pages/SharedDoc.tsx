import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { Detail } from './Section'
import Mark from '../components/Mark'
import { Loading } from '../components/State'
import Title from '../components/Title'
import { sections, type KindId } from '../lib/sections'
import { EMPTY, getShared } from '../lib/useContent'

/**
 * A document opened from a shared link by someone not signed in.
 *
 * No nav, no search, no counts: a visitor can read the page they were handed
 * and nothing else, and the rules would refuse any listing anyway. Everything
 * beyond this page is one "Log in" away.
 */
export default function SharedDoc({ kind, path }: { kind: KindId; path: string }) {
  const meta = sections.find((s) => s.id === kind)!
  const { data, isPending } = useQuery({
    queryKey: ['shared', kind, path],
    queryFn: () => getShared(kind, path),
  })

  return (
    <div className="shared">
      <header className="sharedtop">
        <Link to="/" className="wordmark">
          <Mark />
          Agentix
        </Link>
        <Link className="login" to="/admin">
          Log in
        </Link>
      </header>
      <main className="sheet tw-scope">
        {isPending && <Loading page />}
        {!isPending && data && (
          <Detail item={data} section={kind} meta={meta} content={EMPTY} shared />
        )}
        {!isPending && !data && (
          <div className="page">
            <Title>Not available</Title>
            <h1 className="pagetitle">Not available</h1>
            <p className="standfirst">
              This page is not shared publicly, or the link is wrong. If you have an account,{' '}
              <Link to="/admin">log in</Link> to see it.
            </p>
          </div>
        )}
      </main>
    </div>
  )
}
