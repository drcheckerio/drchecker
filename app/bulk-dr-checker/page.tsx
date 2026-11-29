'use client'
import { useState, useEffect } from 'react'
import Navbar from '@/components/layout/Navbar'
import Footer from '@/components/layout/Footer'
import { DRResult } from '@/types'
import { cleanDomain, getDRColor, getDRRating, getDR4Color, getDR4Rating, colorFor, ratingFor } from '@/lib/utils'
import { ArrowUpDown, Download, Copy, Check, ChevronUp, ChevronDown, Layers, Globe, AlertCircle, Crown } from 'lucide-react'
import Reveal from '@/components/layout/Reveal'
import { FaqJsonLd, BreadcrumbJsonLd } from '@/components/seo/JsonLd'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'

type SortKey = 'domain' | 'dr' | 'dr4' | 'rating'
type CheckMode = 'dr3' | 'dr4' | 'both'
type SortDir = 'asc' | 'desc'

const GUEST_DOMAINS_PER_CHECK = 20
const GUEST_CHECKS_PER_DAY = 10

function getGuestChecksToday(): number {
  if (typeof window === 'undefined') return 0
  try {
    const data = JSON.parse(localStorage.getItem('drc_guest_checks') || '{}')
    const today = new Date().toDateString()
    return data.date === today ? data.count : 0
  } catch { return 0 }
}

function incrementGuestChecks() {
  const today = new Date().toDateString()
  const count = getGuestChecksToday() + 1
  localStorage.setItem('drc_guest_checks', JSON.stringify({ date: today, count }))
  return count
}

const BULK_FAQS = [
              { q: 'How many domains can I check at once with the bulk DR checker?', a: 'Guests can check 20 domains per run, 10 times per day with no account. A free account unlocks 50 domains per check, 10 times daily. Pro ($19/month) checks up to 1,000 domains in a single run with unlimited runs, and is the only plan that can run DR3 vs DR4 across a whole list — the highest bulk DR checking capacity available on any website.' },
              { q: 'Is the DR data accurate and up to date?', a: 'Yes. Every score is pulled from live Ahrefs data at the moment you run the check — the same figures shown inside Ahrefs Site Explorer. We never serve months-old cached databases.' },
              { q: 'Can I export my bulk results?', a: 'Absolutely. Every results table includes one-click CSV download and a copy-to-clipboard option in tab-separated format that pastes perfectly into Excel and Google Sheets.' },
              { q: 'Do I need an Ahrefs subscription to use this?', a: 'No. That is the whole point — you get live Ahrefs DR figures without paying $99+/month for an Ahrefs plan. Our tool is free to start, and just $19/month for full 1,000-domain agency-scale checking with unlimited runs.' },
              { q: 'What format should my domain list be in?', a: 'Anything goes: bare domains, full URLs, with or without www or https. Paste one per line and our system automatically cleans, normalizes, and deduplicates every entry before checking.' },
              { q: 'How often should I re-check DR for my domain lists?', a: 'DR changes as Ahrefs recrawls the web. Agencies typically re-check client and inventory lists weekly; investors re-scan watchlists monthly. With 10 free checks daily on a free account, routine monitoring costs nothing.' },
              { q: 'Why do some domains return a DR of 0?', a: 'A DR of 0 usually means the domain is brand new, has virtually no backlinks known to Ahrefs, or was entered with a typo. Double-check spelling first; if the domain is genuinely new, DR 0 is its real current score.' },
              { q: 'Can I compare Ahrefs\u2019 DR3 and DR4 scores?', a: 'Yes, and for a single domain it is completely free \u2014 no account needed. On the home page you can switch between DR3, DR4 and a side-by-side comparison for any domain. Running that comparison across a whole bulk list is a Pro feature, and there both scores are included in the CSV export.' },
]

export default function BulkCheckerPage() {
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<DRResult[]>([])
  const [sortKey, setSortKey] = useState<SortKey | null>(null)
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(0)
  const [checksUsed, setChecksUsed] = useState<number | null>(null)
  const [openFaq, setOpenFaq] = useState<number | null>(null)
  const [session, setSession] = useState<any>(null)
  const [plan, setPlan] = useState<'guest' | 'free' | 'pro' | 'admin'>('guest')
  const [fullName, setFullName] = useState<string>('')
  const [checkedCount, setCheckedCount] = useState(0)
  const [totalCount, setTotalCount] = useState(0)
  // Pro-only: which Ahrefs model(s) to pull.
  const [mode, setMode] = useState<CheckMode>('dr3')
  const [showingDr4, setShowingDr4] = useState(false)
  const [shownMode, setShownMode] = useState<CheckMode>('dr3')

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session)
      if (session?.user) {
        const { data } = await supabase.from('profiles').select('plan, full_name, is_admin').eq('id', session.user.id).single()
        setPlan(data?.is_admin ? 'admin' : data?.plan === 'pro' ? 'pro' : 'free')
        setFullName(data?.full_name || '')
      }
    })
    const { data: sub } = supabase.auth.onAuthStateChange(async (_e, s) => {
      setSession(s)
      if (s?.user) {
        const { data } = await supabase.from('profiles').select('plan, full_name, is_admin').eq('id', s.user.id).single()
        setPlan(data?.is_admin ? 'admin' : data?.plan === 'pro' ? 'pro' : 'free')
        setFullName(data?.full_name || '')
      } else { setPlan('guest'); setFullName('') }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const isLoggedIn = !!session
  const perCheck = (plan === 'admin' || plan === 'pro') ? 10000 : plan === 'free' ? 50 : GUEST_DOMAINS_PER_CHECK
  const canUseDr4 = plan === 'pro' || plan === 'admin'
  const perDay: number | null = (plan === 'pro' || plan === 'admin') ? null : plan === 'free' ? 10 : GUEST_CHECKS_PER_DAY

  const CHUNK_SIZE = 250
  // Chunks run in parallel. Each one is its own API request, so this is what
  // actually sets the throughput of a big check.
  const PARALLEL_CHUNKS = 4

  const handleCheck = async () => {
    // Guests are limited client-side; logged-in users are enforced server-side by plan.
    if (!isLoggedIn) {
      const used = getGuestChecksToday()
      setChecksUsed(used)
      if (used >= GUEST_CHECKS_PER_DAY) {
        setError(`You've used all ${GUEST_CHECKS_PER_DAY} free checks for today. Sign up free for 50 domains per check — or upgrade to Pro for 1,000 domains with unlimited checks.`)
        return
      }
    }

    const domains = input.split('\n').map(d => d.trim()).filter(Boolean).slice(0, perCheck)
    if (!domains.length) return
    const total = domains.length
    const useMode: CheckMode = canUseDr4 ? mode : 'dr3'
    setLoading(true); setError(''); setResults([]); setSortKey(null)
    setProgress(0); setCheckedCount(0); setTotalCount(total)
    setShowingDr4(useMode === 'both'); setShownMode(useMode)

    // Build every chunk up front so results can be slotted back in order.
    const chunks: string[][] = []
    for (let i = 0; i < domains.length; i += CHUNK_SIZE) {
      chunks.push(domains.slice(i, i + CHUNK_SIZE).map(cleanDomain).filter(Boolean))
    }
    const slots: DRResult[][] = new Array(chunks.length)

    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (session?.access_token) headers['Authorization'] = `Bearer ${session.access_token}`

    let done = 0
    let aborted = false
    let next = 0

    const runOne = async (idx: number) => {
      const res = await fetch('/api/dr-check', {
        method: 'POST', headers, body: JSON.stringify({ domains: chunks[idx], mode: useMode }),
      })
      const data = await res.json()
      if (res.status === 429) { setError(data.error); aborted = true; return }
      if (!data.results) { setError('Failed to fetch results. Please try again.'); aborted = true; return }
      // The server is the authority on which model was actually served.
      if (useMode !== 'dr3' && data.mode === 'dr3') { setShowingDr4(false); setShownMode('dr3') }
      slots[idx] = data.results
      done += chunks[idx].length
      // Show whatever has arrived, still in the order the user pasted.
      setResults(slots.filter(Boolean).flat())
      setCheckedCount(Math.min(done, total))
      setProgress(Math.round((Math.min(done, total) / total) * 100))
    }

    const worker = async () => {
      while (!aborted) {
        const idx = next++
        if (idx >= chunks.length) return
        await runOne(idx)
      }
    }

    try {
      await Promise.all(
        Array.from({ length: Math.min(PARALLEL_CHUNKS, chunks.length) }, worker)
      )
      if (aborted) { setLoading(false); return }
      if (!isLoggedIn) setChecksUsed(incrementGuestChecks())
    } catch { setError('Something went wrong. Please try again.') }
    finally { setLoading(false) }
  }

  const sortedResults = sortKey === null ? [...results] : [...results].sort((a, b) => {
    let cmp = 0
    if (sortKey === 'dr') cmp = a.dr - b.dr
    else if (sortKey === 'dr4') cmp = (a.dr4 ?? 0) - (b.dr4 ?? 0)
    else if (sortKey === 'domain') cmp = a.domain.localeCompare(b.domain)
    else cmp = a.rating.localeCompare(b.rating)
    return sortDir === 'asc' ? cmp : -cmp
  })

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('desc') }
  }

  const downloadCSV = () => {
    const header = showingDr4 ? 'Domain,DR3,DR4,Rating' : shownMode === 'dr4' ? 'Domain,DR4,Rating' : 'Domain,DR Score,Rating'
    const rows = sortedResults.map(r =>
      showingDr4 ? `${r.domain},${r.dr},${r.dr4 ?? ''},${r.rating}` : `${r.domain},${r.dr},${r.rating}`)
    const csv = [header, ...rows, '', 'Checked on drchecker.io — Free Bulk Ahrefs DR Checker'].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'drchecker-io-results.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  const copyResults = async () => {
    const text = sortedResults.map(r =>
      showingDr4 ? `${r.domain}\t${r.dr}\t${r.dr4 ?? ''}\t${r.rating}` : `${r.domain}\t${r.dr}\t${r.rating}`).join('\n')
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const domainCount = input.split('\n').filter(d => d.trim()).length
  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ArrowUpDown className="w-3 h-3 opacity-40" />
    return sortDir === 'asc' ? <ChevronUp className="w-3 h-3" style={{ color: '#FF8A1E' }} /> : <ChevronDown className="w-3 h-3" style={{ color: '#FF8A1E' }} />
  }

  return (
    <div className="min-h-screen">
      <FaqJsonLd faqs={BULK_FAQS} />
      <BreadcrumbJsonLd items={[{ name: 'Home', path: '/' }, { name: 'Bulk DR Checker', path: '/bulk-dr-checker' }]} />
      <Navbar />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-16">
        <div className="text-center mb-10">
          <div className="badge-primary mb-4"><Layers className="w-3 h-3" /> Bulk Checker</div>
          <h1 className="text-3xl sm:text-4xl font-black mb-4 text-white">Bulk DR <span className="gradient-text">Checker</span></h1>
          <p className="text-muted max-w-xl mx-auto">Check Ahrefs Domain Rating for up to 1,000 domains at once — the most powerful bulk DR checker available online. Paste one domain per line.</p>
        </div>

        {(plan === 'pro' || plan === 'admin') ? (
          <div className="mb-8 p-6 sm:p-7 rounded-2xl relative overflow-hidden animate-slide-up"
            style={{ background: 'linear-gradient(135deg, rgba(255,138,30,0.14), rgba(255,106,0,0.06))', border: '1px solid rgba(255,138,30,0.4)', boxShadow: '0 0 50px rgba(255,138,30,0.12)' }}>
            <div className="absolute -top-16 -right-10 w-56 h-56 rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(255,138,30,0.22), transparent 70%)' }} />
            <div className="relative flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0"
                style={{ background: 'linear-gradient(135deg, #FF8A1E, #FF6A00)', boxShadow: '0 0 24px rgba(255,138,30,0.45)' }}>
                <Crown className="w-7 h-7 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <h2 className="text-xl sm:text-2xl font-black text-white">Welcome back{fullName ? `, ${fullName.split(' ')[0]}` : ''}</h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black text-white" style={{ background: 'linear-gradient(135deg, #FF8A1E, #FF6A00)' }}>PRO</span>
                </div>
                <p className="text-sm text-muted leading-relaxed">You have the highest bulk DR capacity available anywhere. Paste your list and go — no daily limits.</p>
              </div>
              <div className="flex gap-3 flex-shrink-0">
                {[{ value: '1,000', label: 'Domains / check' }, { value: '\u221E', label: 'Checks per day' }].map((s) => (
                  <div key={s.label} className="px-4 py-3 rounded-xl text-center" style={{ background: 'rgba(7,11,20,0.45)', border: '1px solid rgba(255,138,30,0.22)' }}>
                    <div className="text-xl font-black" style={{ color: '#FFA94D' }}>{s.value}</div>
                    <div className="text-[11px] text-muted whitespace-nowrap">{s.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-8">
          {[
            { key: 'guest', icon: '👤', label: 'Guest', limit: '20 domains · 10 checks/day', href: '/signup', cta: 'Sign up' },
            { key: 'free', icon: '✅', label: 'Free Account', limit: '50 domains · 10 checks/day', href: '/#pricing', cta: 'Upgrade' },
            { key: 'pro', icon: '👑', label: 'Pro — $19/mo', limit: '1,000 domains · Unlimited · DR4 in bulk', href: '/#pricing', cta: 'Upgrade' },
          ].map((tier) => {
            const active = tier.key === plan
            return (
            <div key={tier.key} className="card p-4 flex items-center gap-3"
              style={active ? { borderColor: 'rgba(255,138,30,0.4)', background: 'rgba(255,138,30,0.05)' } : {}}>
              <span className="text-xl">{tier.icon}</span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white">{tier.label}</div>
                <div className="text-xs text-muted truncate">{tier.limit}</div>
              </div>
              {active
                ? <span className="ml-auto text-xs font-bold flex-shrink-0" style={{ color: '#FF8A1E' }}>Current</span>
                : <Link href={tier.href} className="ml-auto text-xs font-bold hover:underline flex-shrink-0" style={{ color: '#FF8A1E' }}>{tier.cta}</Link>}
            </div>
          )})}
        </div>
        )}

        <div className="card p-5 sm:p-6 mb-6" style={{ background: 'rgba(15,22,41,0.65)' }}>
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <label className="text-sm font-bold text-white">Enter Domains <span className="text-muted font-normal">(one per line)</span></label>
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${domainCount > perCheck ? '' : 'text-muted'}`}
              style={domainCount > perCheck ? { color: '#F59E0B', background: 'rgba(245,158,11,0.12)' } : {}}>
              {domainCount.toLocaleString()} / {perCheck.toLocaleString()} domains
            </span>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={"example.com\nahrefs.com\ngoogle.com"}
            rows={8}
            className="input-dark w-full px-4 py-3 text-sm font-mono resize-none"
          />
          {domainCount > perCheck && (
            <div className="mt-2 flex items-center gap-2 text-xs flex-wrap" style={{ color: '#F59E0B' }}>
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              Only the first {perCheck.toLocaleString()} domains will be checked.
              {plan === 'guest' && <> <Link href="/signup" className="underline font-semibold">Sign up free</Link> for 50 per check.</>}
              {plan === 'free' && <> <Link href="/#pricing" className="underline font-semibold">Upgrade to Pro</Link> for 1,000 per check.</>}
            </div>
          )}
          {/* Which Ahrefs model to check — Pro and admin only */}
          {canUseDr4 && (
            <div className="mt-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-semibold text-white">Domain Rating model</span>
                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wide"
                  style={{ background: 'rgba(255,138,30,0.15)', color: '#FFA94D', border: '1px solid rgba(255,138,30,0.3)' }}>PRO</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { k: 'dr3' as CheckMode, label: 'DR3', sub: 'Classic' },
                  { k: 'dr4' as CheckMode, label: 'DR4', sub: 'New model' },
                  { k: 'both' as CheckMode, label: 'Compare', sub: 'Both · slower' },
                ]).map(opt => {
                  const on = mode === opt.k
                  return (
                    <button key={opt.k} type="button" disabled={loading}
                      onClick={() => setMode(opt.k)}
                      className="rounded-xl px-3 py-2.5 text-center transition-all disabled:opacity-60"
                      style={{
                        background: on ? 'rgba(255,138,30,0.12)' : 'rgba(255,255,255,0.03)',
                        border: `1px solid ${on ? 'rgba(255,138,30,0.45)' : 'rgba(255,255,255,0.08)'}`,
                      }}>
                      <div className="text-sm font-bold" style={{ color: on ? '#FFA94D' : '#fff' }}>{opt.label}</div>
                      <div className="text-[10px] text-muted mt-0.5">{opt.sub}</div>
                    </button>
                  )
                })}
              </div>
              <p className="text-[11px] text-muted mt-2">
                {mode === 'both'
                  ? 'Two lookups per domain, so a large list takes about twice as long.'
                  : 'One lookup per domain.'}
              </p>
            </div>
          )}

          <button onClick={handleCheck} disabled={loading || !input.trim()}
            className="mt-4 btn-primary w-full py-3.5 text-sm gap-2">
            {loading
              ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>Checking {checkedCount.toLocaleString()} / {totalCount.toLocaleString()} domains…</>
              : <><Globe className="w-4 h-4" /> Check DR for All Domains</>}
          </button>

          {loading && totalCount > 0 && (
            <div className="mt-4 animate-slide-up">
              <div className="flex items-center justify-between mb-2 text-xs">
                <span className="font-semibold text-white flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full animate-pulse-soft" style={{ background: '#FF8A1E', boxShadow: '0 0 8px #FF8A1E' }}></span>
                  Fetching live Ahrefs DR…
                </span>
                <span className="font-black" style={{ color: '#FFA94D' }}>{progress}%</span>
              </div>
              <div className="w-full h-2.5 rounded-full overflow-hidden" style={{ background: 'rgba(148,163,184,0.12)' }}>
                <div className="h-full rounded-full transition-all duration-500 ease-out relative"
                  style={{ width: `${Math.max(progress, 3)}%`, background: 'linear-gradient(90deg, #FF8A1E, #FF6A00)', boxShadow: '0 0 12px rgba(255,138,30,0.5)' }}>
                  <div className="absolute inset-0 opacity-40" style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.6), transparent)', animation: 'shimmer 1.5s linear infinite' }}></div>
                </div>
              </div>
              <p className="text-xs text-muted mt-2 text-center">{checkedCount.toLocaleString()} of {totalCount.toLocaleString()} domains checked{totalCount >= 500 ? ' · large checks can take up to a minute' : ''}</p>
            </div>
          )}
          {!isLoggedIn && checksUsed !== null && checksUsed < GUEST_CHECKS_PER_DAY && !loading && (
            <p className="mt-3 text-xs text-muted text-center">{GUEST_CHECKS_PER_DAY - checksUsed} of {GUEST_CHECKS_PER_DAY} free checks remaining today · <Link href="/signup" className="underline" style={{ color: '#FFA94D' }}>sign up for 50/check</Link></p>
          )}
          {isLoggedIn && !loading && (
            <p className="mt-3 text-xs text-muted text-center">
              {plan === 'admin' ? 'Admin · 10,000 domains per check · unlimited checks' : plan === 'pro' ? 'Pro plan · 10,000 domains per check · unlimited checks' : 'Free account · 50 domains per check · 10 checks/day · '}
              {plan === 'free' && <Link href="/#pricing" className="underline" style={{ color: '#FFA94D' }}>upgrade to Pro for 1,000/check</Link>}
            </p>
          )}
        </div>

        {error && (
          <div className="mb-6 px-4 py-4 rounded-xl text-sm flex flex-col sm:flex-row items-start sm:items-center gap-3 justify-between"
            style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', color: '#F87171' }}>
            <span>{error}</span>
            <Link href="/signup" className="btn-primary px-4 py-2 text-xs flex-shrink-0">Sign Up Free</Link>
          </div>
        )}

        {results.length > 0 && (
          <div className="card overflow-hidden animate-slide-up" style={{ background: 'rgba(15,22,41,0.65)' }}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between px-5 sm:px-6 py-4 gap-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              <div>
                <h3 className="font-extrabold text-white">{results.length} Results</h3>
                <p className="text-xs text-muted mt-0.5">Tap column headers to sort</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={copyResults} className="btn-outline flex items-center gap-2 px-3 py-2 text-xs">
                  {copied ? <><Check className="w-3.5 h-3.5" style={{ color: '#22C55E' }} />Copied!</> : <><Copy className="w-3.5 h-3.5" />Copy</>}
                </button>
                <button onClick={downloadCSV} className="btn-primary flex items-center gap-2 px-3 py-2 text-xs">
                  <Download className="w-3.5 h-3.5" /> Download CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th onClick={() => handleSort('domain')}><div className="flex items-center gap-1.5">Domain <SortIcon col="domain" /></div></th>
                    <th onClick={() => handleSort('dr')}><div className="flex items-center gap-1.5">{showingDr4 ? 'DR3' : shownMode === 'dr4' ? 'DR4' : 'DR Score'} <SortIcon col="dr" /></div></th>
                    {showingDr4 && (
                      <th onClick={() => handleSort('dr4')}>
                        <div className="flex items-center gap-1.5">
                          DR4
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wide"
                            style={{ background: 'rgba(255,138,30,0.15)', color: '#FFA94D', border: '1px solid rgba(255,138,30,0.3)' }}>NEW</span>
                          <SortIcon col="dr4" />
                        </div>
                      </th>
                    )}
                    <th onClick={() => handleSort('rating')}><div className="flex items-center gap-1.5">Rating <SortIcon col="rating" /></div></th>
                  </tr>
                </thead>
                <tbody>
                  {sortedResults.map((r, i) => {
                    const rowScale: 'dr3' | 'dr4' = shownMode === 'dr4' ? 'dr4' : 'dr3'
                    const color = colorFor(r.dr, rowScale)
                    const rating = ratingFor(r.dr, rowScale)
                    const dr4Color = r.dr4 !== undefined ? getDR4Color(r.dr4) : color
                    const delta = r.dr4 !== undefined ? r.dr4 - r.dr : 0
                    return (
                      <tr key={i}>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(255,255,255,0.05)' }}>
                              <Globe className="w-3 h-3 text-muted" />
                            </div>
                            <span className="font-semibold text-sm text-white break-all">{r.domain}</span>
                          </div>
                        </td>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-lg flex items-center justify-center text-sm font-black flex-shrink-0" style={{ background: `${color}20`, color }}>
                              {r.dr}
                            </div>
                            <div className="w-16 h-1.5 rounded-full hidden sm:block" style={{ background: 'rgba(255,255,255,0.08)' }}>
                              <div className="h-1.5 rounded-full" style={{ width: `${r.dr}%`, background: color }} />
                            </div>
                          </div>
                        </td>
                        {showingDr4 && (
                          <td>
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded-lg flex items-center justify-center text-sm font-black flex-shrink-0"
                                style={{ background: `${dr4Color}20`, color: dr4Color }}>
                                {r.dr4 ?? '—'}
                              </div>
                              {r.dr4 !== undefined && (
                                <div className="min-w-0">
                                  <div className="text-[10px] font-bold leading-tight truncate" style={{ color: dr4Color }}>
                                    {getDR4Rating(r.dr4)}
                                  </div>
                                  {delta !== 0 && (
                                    <div className="text-[11px] font-bold tabular-nums leading-tight"
                                      style={{ color: delta > 0 ? '#22C55E' : '#EF4444' }}>
                                      {delta > 0 ? '+' : ''}{delta}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        )}
                        <td>
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold"
                            style={{ background: `${color}18`, color, border: `1px solid ${color}35` }}>
                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }}></span>
                            {rating}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-4 grid grid-cols-2 sm:grid-cols-4 gap-4" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
              {[
                { label: 'Average DR', value: Math.round(results.reduce((s, r) => s + r.dr, 0) / results.length) },
                { label: 'Highest DR', value: Math.max(...results.map(r => r.dr)) },
                { label: 'Lowest DR', value: Math.min(...results.map(r => r.dr)) },
                { label: 'Excellent (70+)', value: results.filter(r => r.dr >= 70).length },
              ].map((stat) => (
                <div key={stat.label} className="text-center">
                  <div className="text-xl font-black gradient-text">{stat.value}</div>
                  <div className="text-xs text-muted">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Upgrade banner — hidden for users who are already Pro */}
        {plan !== 'pro' && plan !== 'admin' && (
        <div className="mt-8 card-glow p-6 text-center">
          <Crown className="w-8 h-8 mx-auto mb-3" style={{ color: '#FF8A1E' }} />
          <h3 className="font-extrabold text-white mb-2">Unlock the Full Power of Bulk DR Checking</h3>
          <p className="text-muted text-sm mb-5 max-w-md mx-auto">Free account: 50 domains × 10 checks/day. Pro ($19/mo): 1,000 domains per check with unlimited checks. No other bulk DR checker comes close.</p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            {plan === 'guest' && <Link href="/signup" className="btn-primary px-6 py-2.5 text-sm">Sign Up Free</Link>}
            <Link href="/#pricing" className={`${plan === 'guest' ? 'btn-outline' : 'btn-primary'} px-6 py-2.5 text-sm`}>Go Pro — $19/mo</Link>
          </div>
        </div>
        )}

        {/* ===== 2000+ WORD SEO CONTENT — single card ===== */}
        <Reveal>
        <article className="legal-content card p-6 sm:p-9 mt-10">
          <h2 className="text-2xl sm:text-3xl font-black text-white mb-2" style={{ marginTop: 0 }}>Bulk DR Checker — The Complete Guide to Checking Domain Rating at Scale</h2>
          <p>If you work with more than a handful of websites, checking Domain Rating one domain at a time is simply not an option. Whether you are an SEO agency managing dozens of client sites, a link builder vetting hundreds of prospects, a domain investor evaluating an entire portfolio, or a digital marketing specialist auditing competitors — you need a <strong>bulk DR checker</strong> that can process large lists of domains quickly, accurately, and affordably. That is exactly what this tool was built for, and on this page we explain everything you need to know about bulk Domain Rating checking: what it is, why it matters, who needs it, and why no other website currently offers bulk checking at the scale we do.</p>

          <h2>What is a Bulk DR Checker?</h2>
          <p>A <strong>bulk DR checker</strong> is a tool that retrieves the Ahrefs Domain Rating for many domains simultaneously, instead of forcing you to look them up one by one. Domain Rating — usually shortened to DR — is Ahrefs' authority metric, scoring every website's backlink strength on a logarithmic scale from 0 to 100. It has become the universal shorthand for website authority across the entire SEO industry: link marketplaces list inventory by DR, agencies report client progress in DR, and website buyers filter acquisition targets by DR before anything else.</p>
          <p>The problem is access. Checking DR normally requires an Ahrefs subscription starting at $99+ per month, and even inside Ahrefs, checking large lists means using Batch Analysis with its own limits and workflow friction. Free single-domain checkers exist across the web, but they force you into a painful copy-paste loop: one domain in, one result out, repeat two hundred times. A proper bulk domain rating checker eliminates all of that — you paste your entire list, click once, and receive every DR score in a sortable, exportable table within seconds.</p>

          <h2>Why Bulk DR Checking is a Must-Have for SEO Agencies</h2>
          <p>For SEO agencies and digital marketing specialists, bulk DR checking is not a convenience — it is core infrastructure. Consider the daily reality of agency work. A single link building campaign might involve screening 300 prospect domains gathered from outreach lists, competitor backlink exports, and marketplace inventories. Before a single email is sent, every one of those domains needs an authority check, because pitching or purchasing placements on weak domains wastes budget and can even harm client sites. Checking 300 domains manually at even 20 seconds per lookup is nearly two hours of mindless copy-paste work. Our bulk DR checker does it in one click.</p>
          <p>The same applies to reporting and monitoring. Agencies managing 30, 50, or 100 client websites need regular DR updates to demonstrate progress, catch sudden drops, and spot opportunities. Running the full client roster through a bulk checker weekly takes under a minute and produces a clean CSV that drops straight into reports and dashboards. Digital marketing teams use the identical workflow for competitor tracking — maintaining a watchlist of rival domains and monitoring how their authority evolves month over month.</p>
          <p>Link builders and blogger outreach specialists arguably benefit most of all. The link economy runs on DR: placement prices, prospect prioritization, and inventory valuation are all DR-driven. Anyone selling links needs current DR figures for their entire inventory at all times, and anyone buying links needs to verify claimed DR values before paying. A bulk domain rating checker turns both tasks from an afternoon of work into a coffee-break job.</p>

          <h2>No Other Website Offers This Much Bulk Checking</h2>
          <p>Here is the honest state of the market: most free DR checkers allow exactly one domain at a time. The handful that support bulk input typically cap you at 5, 10, or at best 20 domains per run, often behind aggressive captchas, and frequently serve cached or outdated scores. For anyone doing serious volume, those limits make the tools effectively useless.</p>
          <p>Our bulk DR checker was built specifically to break that ceiling. As a <strong>guest with no account</strong>, you can check 20 domains per run, 10 times per day — matching or beating the best free tools available. Create a <strong>free account</strong> and your capacity jumps to 50 domains per check, 10 times per day at zero cost. Need serious volume? Our <strong>Pro plan at just $19/month</strong> unlocks 1,000 domains in a single check with unlimited checks — a scale of bulk DR checking that, to our knowledge, no other website on the internet currently offers.</p>
          <p>Every result is pulled from <strong>live Ahrefs data</strong> — the same figures you would see inside Ahrefs Site Explorer at that moment, not stale snapshots from a months-old database. When you are pricing a link placement or approving a domain purchase, that freshness is the difference between a good decision and an expensive mistake.</p>

          <h2>Who Needs a Bulk Domain Rating Checker?</h2>
          <p><strong>SEO agencies</strong> use bulk DR checks for client reporting, prospect vetting, competitor monitoring, and monthly authority audits across their entire portfolio. <strong>Link builders and outreach specialists</strong> screen hundreds of prospects before campaigns and re-verify inventory before every sale. <strong>Domain investors and website flippers</strong> evaluate acquisition lists in seconds — DR is the first filter applied to any list of domains for sale, and checking a 500-domain auction list by hand is unthinkable. <strong>Affiliate marketers and niche site builders</strong> track their own site networks and benchmark against competitors. <strong>Digital PR teams</strong> qualify media targets by authority before pitching. <strong>Publishers selling guest posts</strong> keep their rate cards current by monitoring their own DR regularly. If your work touches more than ten domains, a bulk checker pays for itself the first time you use it.</p>

          <h2>Checking DR of Large Lists — How It Works</h2>
          <p>Using the tool could not be simpler. Paste your domain list into the box above, one domain per line — full URLs, bare domains, with or without www, in any mix. Our system automatically cleans and normalizes every entry, strips protocols and paths, removes duplicates, and queries live Ahrefs data for each unique domain. Within seconds you receive a complete results table showing every domain alongside its current DR score and quality rating: Poor (0–29), Fair (30–49), Good (50–69), or Excellent (70–100).</p>
          <p>The results table is built for real work. <strong>Sort</strong> by domain name, DR score, or rating with a single tap on any column header — instantly surface your strongest domains or isolate the weak ones. <strong>Download the full results as CSV</strong> for spreadsheets, client reports, or your own databases. <strong>Copy to clipboard</strong> in a tab-separated format that pastes perfectly into Google Sheets and Excel. Below the table, summary statistics show your list's average DR, highest and lowest scores, and how many domains reach Excellent status — an instant health snapshot of any portfolio.</p>

          <h2>Regular DR Monitoring — Why Checking Once is Never Enough</h2>
          <p>Domain Rating is not static. Ahrefs continuously recrawls the web, and DR scores shift as backlinks are gained, lost, or revalued. A domain that scored DR 45 in January might be DR 38 by June if key links dropped, or DR 55 if a campaign landed. This is why professionals treat DR checking as an ongoing process — <strong>regular DR updates on large lists</strong> — rather than a one-off lookup.</p>
          <p>Practical monitoring workflows our users run: agencies re-check their full client list every Monday and log the CSV, creating a week-by-week authority timeline. Link sellers re-verify inventory before each price update. Investors re-scan watchlists monthly to catch domains whose authority is rising before the market prices it in. Site owners running their own link-building campaigns track their climb week by week against the same list. With free accounts allowing 10 bulk checks daily, this kind of routine monitoring costs nothing — and Pro's unlimited checks remove the ceiling entirely for agencies running many lists per day.</p>

          <h2>Bulk DR Checker vs. Ahrefs Batch Analysis</h2>
          <p>Ahrefs' own Batch Analysis is excellent, but it requires a paid Ahrefs subscription starting at $99+/month, consumes your plan's credits, and is one more interface inside an already dense toolset. If DR lookups are the specific job you need done, paying $99+ for it makes no sense. Our tool delivers the same live DR figures — because the data comes from Ahrefs — through a purpose-built, lightning-fast interface at a fraction of the cost: free for most users and just $19/month for full agency-scale 1,000-domain volume with unlimited checks. Many of our users run full Ahrefs subscriptions for deep research and still use our bulk checker daily simply because it is faster for the DR-list workflow.</p>

          <h2>Tips for Getting the Most From Bulk DR Checks</h2>
          <p>A few practices that separate professionals: <strong>Deduplicate at the source</strong> — our tool removes duplicates automatically, but clean lists keep your check limits efficient. <strong>Sort by DR descending</strong> immediately after each check to prioritize outreach from the top down. <strong>Keep dated CSV exports</strong> — a folder of weekly exports becomes a longitudinal authority database that reveals trends no single check can show. <strong>Cross-reference before purchases</strong> — when buying domains or placements, always run your own fresh bulk check rather than trusting seller-provided screenshots; scores change and screenshots get doctored. <strong>Benchmark in context</strong> — a DR 35 domain is weak in the finance niche but potentially strong in a narrow local niche; always compare against direct competitors, which is exactly what checking them all in one bulk run makes effortless.</p>

          <h2>Start Bulk Checking Now — Free</h2>
          <p>The tool at the top of this page is live and ready. Paste your list, hit check, and get every Ahrefs DR score in seconds — no signup required to start. When you hit the guest limit, a <a href="/signup">free account</a> takes ten seconds to create and gives you 50 domains per check, 10 times a day. Need more? <a href="/#pricing">Pro at just $19/month</a> gives you the largest bulk DR checking capacity available anywhere online: 1,000 domains per check, unlimited checks, forever. Questions? <a href="/contact">Contact us</a> — we respond fast.</p>
        </article>
        </Reveal>

        {/* ===== Q&A ===== */}
        <div className="mt-10">
          <Reveal>
            <div className="text-center mb-8">
              <div className="badge-primary mb-4 inline-flex">Q&A</div>
              <h2 className="text-2xl sm:text-3xl font-black text-white">Bulk DR Checker — <span className="gradient-text">Questions & Answers</span></h2>
            </div>
          </Reveal>
          <div className="space-y-3">
            {BULK_FAQS.map((faq, i) => (
              <Reveal key={i} delay={i * 40}>
                <div className="card overflow-hidden">
                  <button onClick={() => setOpenFaq(openFaq === i ? null : i)}
                    className="w-full flex items-center justify-between p-5 text-left transition-colors hover:bg-white/[0.02]">
                    <span className="font-semibold text-sm pr-4 text-white">{faq.q}</span>
                    <ChevronDown className={`w-4 h-4 text-muted flex-shrink-0 transition-transform duration-300 ${openFaq === i ? 'rotate-180' : ''}`} />
                  </button>
                  <div className="grid transition-all duration-300" style={{ gridTemplateRows: openFaq === i ? '1fr' : '0fr' }}>
                    <div className="overflow-hidden">
                      <div className="px-5 pb-5 pt-1">
                        <p className="text-muted text-sm leading-relaxed">{faq.a}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
      <Footer />
    </div>
  )
}
