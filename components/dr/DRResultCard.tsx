'use client'
import { useRef, useState, useEffect } from 'react'
import { Download, Globe, TrendingUp, ChevronRight, BarChart3, ArrowRight, ChevronUp, ChevronDown, Check, Share2 } from 'lucide-react'
import DRSpeedometer from './DRSpeedometer'
import { DRResult } from '@/types'
import { getDRColor, getDRRating, getDR4Color, getDR4Rating, getDR4Band, colorFor, ratingFor, DR4_BANDS } from '@/lib/utils'
import Link from 'next/link'

interface DRResultCardProps {
  result: DRResult
  domain: string
  /** Which model produced result.dr — in 'dr4' mode it is a DR4 score. */
  mode?: 'dr3' | 'dr4' | 'both'
}

export default function DRResultCard({ result, domain, mode = 'dr3' }: DRResultCardProps) {
  const exportRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [startAnim, setStartAnim] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [shared, setShared] = useState(false)

  const shareResult = async () => {
    const txt = hasDr4
      ? `${domain} — DR3 ${result.dr}, DR4 ${result.dr4} (${getDR4Rating(result.dr4 as number)}) · checked on drchecker.io`
      : `${domain} — DR ${result.dr} (${rating}) · checked on drchecker.io`
    const url = typeof window !== 'undefined' ? `${window.location.origin}/?d=${encodeURIComponent(domain)}` : 'https://drchecker.io'
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).share) {
        await (navigator as any).share({ title: `${domain} Domain Rating`, text: txt, url })
        return
      }
      await navigator.clipboard.writeText(`${txt}\n${url}`)
      setShared(true); setTimeout(() => setShared(false), 2000)
    } catch { /* user dismissed the share sheet */ }
  }
  const headScale: 'dr3' | 'dr4' = mode === 'dr4' ? 'dr4' : 'dr3'
  const color = colorFor(result.dr, headScale)
  const rating = ratingFor(result.dr, headScale)

  // Ahrefs ships two Domain Rating models. DR4 is only present when a Pro
  // user ran a comparison; DR3 stays the headline score either way.
  const hasDr4 = result.dr4 !== undefined
  const dr4Color = hasDr4 ? getDR4Color(result.dr4 as number) : color
  const dr4Rating = hasDr4 ? getDR4Rating(result.dr4 as number) : ''
  const dr4Delta = hasDr4 ? (result.dr4 as number) - result.dr : 0

  // Compact DR4 panel — sits where the two stat tiles normally go on desktop,
  // and under the gauge on mobile. Smaller gauge, same live needle.
  const dr4Card = hasDr4 ? (
    <div className="card p-3.5 sm:p-5" style={{ background: 'rgba(15,22,41,0.65)', border: '1px solid rgba(255,138,30,0.35)' }}>
      <div className="flex items-center justify-between gap-2 mb-1">
        <div>
          <p className="text-xs font-extrabold tracking-wide" style={{ color: '#FFA94D' }}>DR4 · NEW MODEL</p>
          <p className="text-[11px] text-muted mt-0.5">Ahrefs&apos; updated Domain Rating</p>
        </div>
        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wide flex-shrink-0"
          style={{ background: 'rgba(255,138,30,0.16)', border: '1px solid rgba(255,138,30,0.4)', color: '#FFA94D' }}>NEW</span>
      </div>
      <div className="flex justify-center">
        <DRSpeedometer score={result.dr4 as number} size={200} animated={true} start={startAnim} scale="dr4" />
      </div>
      <div className="flex items-center justify-center gap-2 mt-1">
        <span className="text-[11px] text-muted font-semibold">vs DR3 {result.dr}</span>
        <span className="px-2 py-0.5 rounded-lg text-xs font-black tabular-nums"
          style={{
            background: dr4Delta > 0 ? 'rgba(34,197,94,0.14)' : dr4Delta < 0 ? 'rgba(239,68,68,0.14)' : 'rgba(255,255,255,0.05)',
            color: dr4Delta > 0 ? '#22C55E' : dr4Delta < 0 ? '#EF4444' : '#8B96AD',
          }}>
          {dr4Delta > 0 ? '+' : ''}{dr4Delta}
        </span>
      </div>
    </div>
  ) : null


  // Start needle animation only once the card is fully visible on screen
  useEffect(() => {
    const el = cardRef.current
    if (!el) return
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.intersectionRatio >= 0.55) {
            setStartAnim(true)
            obs.disconnect()
          }
        })
      },
      { threshold: [0.55] }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  // The legend must describe the model actually on screen — a DR4 score next
  // to DR3's four bands contradicts itself.
  const scoreRanges = headScale === 'dr4'
    ? DR4_BANDS.map(b => ({
        range: `${b.min} – ${b.max}`,
        label: b.label,
        color: b.color,
        active: result.dr >= b.min && result.dr <= b.max,
      }))
    : [
        { range: '0 – 29', label: 'Poor', color: '#EF4444', active: result.dr < 30 },
        { range: '30 – 49', label: 'Fair', color: '#F59E0B', active: result.dr >= 30 && result.dr < 50 },
        { range: '50 – 69', label: 'Good', color: '#3B82F6', active: result.dr >= 50 && result.dr < 70 },
        { range: '70 – 100', label: 'Excellent', color: '#22C55E', active: result.dr >= 70 },
      ]

  const drMessage = headScale === 'dr4'
    ? getDR4Band(result.dr).blurb
    : result.dr >= 70 ? 'Top-tier rating — an outstanding backlink profile.' :
      result.dr >= 50 ? 'Solid rating — a healthy, growing backlink profile.' :
      result.dr >= 30 ? 'Moderate rating — clear room to increase authority.' :
      'Low rating — increasing DR will unlock real SEO power.'

  const downloadAsPNG = async () => {
    try {
      setDownloading(true)
      // Give the hidden export card one frame to fully paint
      await new Promise((r) => setTimeout(r, 350))
      const html2canvas = (await import('html2canvas')).default
      if (!exportRef.current) return
      const canvas = await html2canvas(exportRef.current, {
        backgroundColor: '#0A0F1E',
        scale: 2,
        useCORS: true,
        logging: false,
        windowWidth: 1000,
      })
      const link = document.createElement('a')
      link.download = `${domain}-dr-score.png`
      link.href = canvas.toDataURL('image/png')
      link.click()
    } catch (err) {
      console.error('Download failed:', err)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="animate-slide-up">
      <div className="hidden lg:flex justify-end mb-3">
        <button onClick={downloadAsPNG} disabled={downloading}
          className="flex items-center gap-2 px-4 py-2 rounded-xl card text-sm font-semibold text-muted hover:text-white transition-colors disabled:opacity-50">
          <Download className="w-4 h-4" /> {downloading ? 'Preparing...' : 'Download'}
        </button>
      </div>

      {/* ===== ON-SCREEN CARD ===== */}
      <div ref={cardRef} className="rounded-2xl p-3 sm:p-6" style={{ background: '#0A0F1E', border: '1px solid rgba(148,163,184,0.12)' }}>
        {/* ===== Desktop compare: gauges left, details right ===== */}
        {hasDr4 && (
          <div className="hidden lg:grid gap-6 items-center" style={{ gridTemplateColumns: '1.3fr 1fr' }}>

            {/* Left: both gauges, identical size, delta centred between them */}
            <div className="grid items-center" style={{ gridTemplateColumns: '1fr auto 1fr' }}>
              {[
                { label: 'DR3', sub: 'CLASSIC', val: result.dr, c: color, scale: 'dr3' as const, isNew: false },
                { label: 'DR4', sub: 'NEW MODEL', val: result.dr4 as number, c: dr4Color, scale: 'dr4' as const, isNew: true },
              ].map((m, i) => (
                <div key={m.label} className={`flex flex-col items-center ${i === 1 ? 'order-3' : ''}`}>
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="text-sm font-black tracking-wide" style={{ color: m.c }}>{m.label}</span>
                    <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold tracking-wide whitespace-nowrap"
                      style={m.isNew
                        ? { background: 'rgba(255,138,30,0.18)', color: '#FFA94D', border: '1px solid rgba(255,138,30,0.45)' }
                        : { background: 'rgba(255,255,255,0.06)', color: '#8B96AD', border: '1px solid rgba(255,255,255,0.1)' }}>{m.sub}</span>
                  </div>
                  <DRSpeedometer score={m.val} size={168} animated={true} start={startAnim} scale={m.scale} />
                </div>
              ))}

              {/* Centre: the change between the two models */}
              <div className="order-2 flex flex-col items-center px-3">
                <span className="text-[9px] font-bold uppercase tracking-widest text-muted mb-1.5">Change</span>
                <span className="inline-flex items-center justify-center rounded-xl px-3 py-2 text-lg font-black tabular-nums"
                  style={{
                    background: dr4Delta > 0 ? 'rgba(34,197,94,0.14)' : dr4Delta < 0 ? 'rgba(239,68,68,0.14)' : 'rgba(255,255,255,0.05)',
                    border: `1px solid ${dr4Delta > 0 ? 'rgba(34,197,94,0.45)' : dr4Delta < 0 ? 'rgba(239,68,68,0.45)' : 'rgba(255,255,255,0.12)'}`,
                    color: dr4Delta > 0 ? '#22C55E' : dr4Delta < 0 ? '#EF4444' : '#8B96AD',
                  }}>
                  {dr4Delta > 0 ? '+' : ''}{dr4Delta}
                </span>
              </div>
            </div>

            {/* Right: everything else */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(255,138,30,0.15)' }}>
                  <Globe className="w-4 h-4" style={{ color: '#FF8A1E' }} />
                </div>
                <h3 className="font-extrabold text-base text-white truncate">{domain}</h3>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { k: 'DR3', v: result.dr, c: color, band: rating },
                  { k: 'DR4', v: result.dr4 as number, c: dr4Color, band: dr4Rating },
                ].map(x => (
                  <div key={x.k} className="rounded-xl px-3 py-2.5" style={{ background: `${x.c}12`, border: `1px solid ${x.c}3d` }}>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-muted">{x.k}</div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-2xl font-black tabular-nums" style={{ color: x.c }}>{x.v}</span>
                      <span className="text-[11px] font-bold truncate" style={{ color: x.c }}>{x.band}</span>
                    </div>
                  </div>
                ))}
              </div>

              <p className="text-xs text-muted leading-relaxed">{drMessage}</p>

              <div className="flex items-center justify-between gap-2 mt-auto pt-2">
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
                  style={{ background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.3)', color: '#22C55E' }}>
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse-soft"></span>
                  Live Ahrefs Data
                </span>
                <span className="flex items-center gap-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo-mark.png" alt="drchecker.io" width={16} height={16} className="rounded" />
                  <span className="text-[11px] font-bold text-white">Checked on <span style={{ color: '#FF8A1E' }}>drchecker.io</span></span>
                </span>
              </div>
            </div>
          </div>
        )}

        <div className={`grid grid-cols-1 gap-4 ${hasDr4 ? 'lg:hidden' : 'lg:grid-cols-5'}`}>

          {/* Left: gauge */}
          <div className={`card p-3.5 sm:p-5 ${hasDr4 ? '' : 'lg:col-span-3'}`} style={{ background: 'rgba(15,22,41,0.65)' }}>
            <div className="flex items-start justify-between gap-2 mb-2 flex-nowrap">
              <div className="min-w-0">
                <h3 className="font-extrabold text-sm sm:text-base text-white tracking-wide">
                  <span className={hasDr4 ? 'hidden lg:inline' : 'hidden'}>DR3 · CLASSIC</span>
                  <span className={hasDr4 ? 'lg:hidden' : ''}>DOMAIN RATING</span>
                </h3>
                <p className="text-[11px] sm:text-xs text-muted mt-0.5 truncate">Ahrefs Domain Rating</p>
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold flex-shrink-0"
                style={{ background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.3)', color: '#22C55E' }}>
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse-soft"></span>
                <span className="hidden sm:inline">Live Ahrefs Data</span>
                <span className="sm:hidden">Live</span>
              </div>
            </div>

            <div className={`${hasDr4 ? 'hidden lg:flex' : 'flex'} justify-center my-1`}>
              <DRSpeedometer score={result.dr} size={hasDr4 ? 200 : 215} animated={true} start={startAnim} scale={headScale} />
            </div>

            {/* Mobile comparison: horizontal bars instead of two gauges, so the
                whole result fits on one phone screen and can be screenshotted. */}
            {hasDr4 && (
              <div className="lg:hidden space-y-2.5">
                {[
                  { label: 'DR3', sub: 'CLASSIC', val: result.dr, c: color, band: rating, isNew: false },
                  { label: 'DR4', sub: 'NEW MODEL', val: result.dr4 as number, c: dr4Color, band: dr4Rating, isNew: true },
                ].map((row) => (
                  <div key={row.label} className="relative rounded-xl px-3 py-2.5 overflow-hidden"
                    style={{
                      background: `linear-gradient(145deg, ${row.c}1a 0%, rgba(10,15,30,0.9) 55%, rgba(6,10,20,0.95) 100%)`,
                      border: `1px solid ${row.c}59`,
                      boxShadow: `0 6px 18px -8px ${row.c}99, inset 0 1px 0 rgba(255,255,255,0.10)`,
                    }}>
                    {/* glossy top edge for depth */}
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-px"
                      style={{ background: `linear-gradient(90deg, transparent, ${row.c}bb, transparent)` }} />

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-lg font-black leading-none" style={{ color: row.c, textShadow: `0 0 14px ${row.c}66` }}>{row.label}</span>
                        <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold tracking-wide whitespace-nowrap"
                          style={row.isNew
                            ? { background: 'rgba(255,138,30,0.18)', color: '#FFA94D', border: '1px solid rgba(255,138,30,0.45)' }
                            : { background: 'rgba(255,255,255,0.06)', color: '#8B96AD', border: '1px solid rgba(255,255,255,0.1)' }}>{row.sub}</span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <span className="text-2xl font-black tabular-nums leading-none"
                          style={{ color: row.c, textShadow: `0 0 18px ${row.c}55` }}>{row.val}</span>
                        {row.isNew && dr4Delta !== 0 && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-black tabular-nums"
                            style={{
                              background: dr4Delta > 0 ? 'rgba(34,197,94,0.16)' : 'rgba(239,68,68,0.16)',
                              border: `1px solid ${dr4Delta > 0 ? 'rgba(34,197,94,0.45)' : 'rgba(239,68,68,0.45)'}`,
                              color: dr4Delta > 0 ? '#22C55E' : '#EF4444',
                            }}>
                            {dr4Delta > 0 ? '+' : ''}{dr4Delta}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* bar and band share one row to keep the card short */}
                    <div className="flex items-center gap-2.5 mt-2">
                      <div className="flex-1 h-2 rounded-full overflow-hidden relative"
                        style={{ background: 'rgba(0,0,0,0.45)', boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.6)' }}>
                        <div className="h-full rounded-full transition-all duration-1000 ease-out relative"
                          style={{
                            width: startAnim ? `${Math.max(2, row.val)}%` : '0%',
                            background: `linear-gradient(90deg, ${row.c}cc, ${row.c})`,
                            boxShadow: `0 0 10px ${row.c}aa`,
                          }}>
                          <div className="absolute inset-x-0 top-0 h-1/2 rounded-full" style={{ background: 'rgba(255,255,255,0.22)' }} />
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold flex-shrink-0"
                        style={{ background: `${row.c}1f`, color: row.c, border: `1px solid ${row.c}59` }}>
                        <Check className="w-3 h-3" />
                        {row.band}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Desktop-only: credit below the speedometer */}
            <div className="hidden lg:flex items-center justify-center mt-4 py-2.5 rounded-xl" style={{ background: 'rgba(255,138,30,0.07)', border: '1px solid rgba(255,138,30,0.2)' }}>
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo-mark.png" alt="drchecker.io" width={20} height={20} className="rounded-md" />
                <span className="text-xs font-bold text-white">Checked on <span style={{ color: '#FF8A1E' }}>drchecker.io</span></span>
                <span className="text-xs text-muted">— Free Bulk Ahrefs DR Checker</span>
              </div>
            </div>

            {/* Mobile-only: credit ABOVE result — stays in every screenshot */}
            <div className="lg:hidden flex items-center justify-center mt-3 py-2.5 rounded-xl" style={{ background: 'rgba(255,138,30,0.07)', border: '1px solid rgba(255,138,30,0.2)' }}>
              <div className="flex items-center gap-2 flex-wrap">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo-mark.png" alt="drchecker.io" width={20} height={20} className="rounded-md" />
                <span className="text-xs font-bold text-white">Checked on <span style={{ color: '#FF8A1E' }}>drchecker.io</span></span>
                <span className="text-xs text-muted hidden sm:inline">— Free Bulk Ahrefs DR Checker</span>
              </div>
            </div>
            {/* Mobile-only: actions, between the credit and the result */}
            <div className="lg:hidden grid grid-cols-2 gap-2.5 mt-2.5">
              <button onClick={downloadAsPNG} disabled={downloading}
                className="btn-primary py-2.5 text-sm gap-2 disabled:opacity-60">
                <Download className="w-4 h-4" /> {downloading ? 'Preparing…' : 'Download'}
              </button>
              <button onClick={shareResult}
                className="flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold text-white transition-all"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)' }}>
                <Share2 className="w-4 h-4" /> {shared ? 'Copied!' : 'Share'}
              </button>
            </div>

            {/* Mobile-only: domain result info */}
            <div className="lg:hidden rounded-xl p-2.5 mt-2.5" style={{ background: 'rgba(7,11,20,0.7)', border: '1px solid rgba(148,163,184,0.1)' }}>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-5 h-5 rounded flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(255,138,30,0.15)' }}>
                  <Globe className="w-3 h-3" style={{ color: '#FF8A1E' }} />
                </div>
                <span className="font-bold text-sm text-white truncate">{domain}</span>
              </div>
              <p className="text-[11px] text-muted leading-snug">
                {hasDr4
                  ? <>{domain} scores <span className="font-extrabold" style={{ color }}>{result.dr} on DR3</span> and <span className="font-extrabold" style={{ color: dr4Color }}>{result.dr4} on DR4 ({dr4Rating})</span>. {drMessage}</>
                  : <>{domain} has a <span className="font-extrabold" style={{ color }}>DR of {result.dr}</span>. {drMessage}</>}
              </p>
            </div>
          </div>

          {/* Right: panels — desktop only */}
          <div className={`hidden lg:flex flex-col gap-4 ${hasDr4 ? '' : 'lg:col-span-2'}`}>
            {hasDr4 ? dr4Card : (
            <div className="grid grid-cols-2 gap-4">
              <div className="card p-4" style={{ background: 'rgba(15,22,41,0.65)' }}>
                <p className="text-xs text-muted font-semibold mb-3">{headScale === 'dr4' ? 'DR4 Score' : 'DR Score'}</p>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(255,138,30,0.15)', border: '1px solid rgba(255,138,30,0.3)' }}>
                    <TrendingUp className="w-5 h-5" style={{ color: '#FF8A1E' }} />
                  </div>
                  <div>
                    <div className="text-2xl font-black" style={{ color }}>{result.dr}</div>
                    <div className="text-xs text-muted">out of 100</div>
                  </div>
                </div>
              </div>
              <div className="card p-4" style={{ background: 'rgba(15,22,41,0.65)' }}>
                <p className="text-xs text-muted font-semibold mb-3">Rating Scale</p>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(30,41,66,0.6)', border: '1px solid rgba(148,163,184,0.12)' }}>
                    <BarChart3 className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <div className="text-2xl font-black text-white">0–100</div>
                    <div className="text-xs text-muted">Ahrefs Rating</div>
                  </div>
                </div>
              </div>
            </div>
            )}

            {!hasDr4 && (
            <div className="card p-4" style={{ background: 'rgba(15,22,41,0.65)' }}>
              <p className="text-xs font-extrabold text-white uppercase tracking-wider mb-2.5">{headScale === 'dr4' ? 'DR4 Score Range' : 'DR Score Range'}</p>
              {/* One strip rather than a grid of cards — the DR4 scale has ten
                  bands and the grid made this panel taller than the gauge. */}
              <div className="flex gap-0.5 h-3 rounded-full overflow-hidden">
                {scoreRanges.map((r) => (
                  <div key={r.label} className="flex-1 transition-all"
                    style={{ background: r.color, opacity: r.active ? 1 : 0.26, boxShadow: r.active ? `0 0 10px ${r.color}` : 'none' }} />
                ))}
              </div>
              <div className="flex items-center justify-between mt-1.5">
                <span className="text-[10px] text-muted font-semibold">0</span>
                {scoreRanges.filter(r => r.active).map(r => (
                  <span key={r.label} className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                    style={{ background: `${r.color}1f`, color: r.color, border: `1px solid ${r.color}59` }}>
                    {r.range} · {r.label}
                  </span>
                ))}
                <span className="text-[10px] text-muted font-semibold">100</span>
              </div>
            </div>
            )}

            {/* Result for — below DR Score Range */}
            <div className="rounded-xl p-4" style={{ background: 'rgba(7,11,20,0.7)', border: '1px solid rgba(148,163,184,0.1)' }}>
              <p className="text-xs text-muted mb-2 font-semibold">Result for</p>
              <div className="flex items-center gap-2 mb-1.5">
                <div className="w-6 h-6 rounded-md flex items-center justify-center" style={{ background: 'rgba(255,138,30,0.15)' }}>
                  <Globe className="w-3.5 h-3.5" style={{ color: '#FF8A1E' }} />
                </div>
                <span className="font-bold text-sm text-white">{domain}</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                {hasDr4
                  ? <>{domain} scores <span className="font-extrabold" style={{ color }}>{result.dr} on DR3</span> and <span className="font-extrabold" style={{ color: dr4Color }}>{result.dr4} on DR4 ({dr4Rating})</span>. {drMessage}</>
                  : <>{domain} has a <span className="font-extrabold" style={{ color }}>DR of {result.dr}</span>. {drMessage}</>}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bulk checker CTA — below card, not in PNG */}
      <div className="mt-5 card-glow p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(255,138,30,0.2)', border: '1px solid rgba(255,138,30,0.4)' }}>
            <TrendingUp className="w-6 h-6" style={{ color: '#FF8A1E' }} />
          </div>
          <div className="flex-1">
            <p className="font-extrabold text-white text-base mb-1">Checking more than {domain}?</p>
            <p className="text-sm text-muted leading-relaxed">Run a whole list at once with the Bulk DR Checker — up to 1,000 domains per check on Pro, with CSV export.</p>
          </div>
          <Link href="/bulk-dr-checker" className="btn-primary px-6 py-3 text-sm flex-shrink-0 w-full sm:w-auto">
            Bulk Check Domains <ChevronRight className="w-4 h-4 ml-1" />
          </Link>
        </div>
      </div>

      {/* ===== HIDDEN EXPORT CARD (clean, solid colors, static needle — used only for PNG) ===== */}
      <div style={{ position: 'fixed', left: '-10000px', top: 0, pointerEvents: 'none' }}>
        <div ref={exportRef} style={{ width: 900, background: '#0A0F1E', border: '1px solid #2A3348', borderRadius: 20, padding: 28, fontFamily: 'Inter, sans-serif' }}>
          {!hasDr4 && (
          <div style={{ display: 'flex', gap: 20 }}>
            {/* Left */}
            <div style={{ flex: '1 1 55%', background: '#101830', border: '1px solid #2A3348', borderRadius: 16, padding: 22 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: '#fff', letterSpacing: 0.5 }}>DOMAIN RATING</div>
                  <div style={{ fontSize: 11, color: '#8B96AD', marginTop: 2 }}>Ahrefs Domain Rating</div>
                </div>
                <div style={{ background: '#0E2418', border: '1px solid #1E5A38', color: '#22C55E', fontSize: 11, fontWeight: 600, borderRadius: 999, padding: '5px 12px' }}>
                  ● Live Ahrefs Data
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
                <DRSpeedometer score={result.dr} size={250} animated={false} scale={headScale} />
              </div>
            </div>

            {/* Right */}
            <div style={{ flex: '1 1 45%', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', gap: 14 }}>
                <div style={{ flex: 1, background: '#101830', border: '1px solid #2A3348', borderRadius: 14, padding: 16 }}>
                  <div style={{ fontSize: 11, color: '#8B96AD', fontWeight: 600, marginBottom: 8 }}>{headScale === 'dr4' ? 'DR4 Score' : 'DR Score'}</div>
                  <div style={{ fontSize: 26, fontWeight: 900, color }}>{result.dr}<span style={{ fontSize: 12, color: '#8B96AD', fontWeight: 500 }}> /100</span></div>
                </div>
                <div style={{ flex: 1, background: '#101830', border: '1px solid #2A3348', borderRadius: 14, padding: 16 }}>
                  <div style={{ fontSize: 11, color: '#8B96AD', fontWeight: 600, marginBottom: 8 }}>Rating Scale</div>
                  <div style={{ fontSize: 26, fontWeight: 900, color: '#fff' }}>0–100</div>
                </div>
              </div>

              <div style={{ background: '#101830', border: '1px solid #2A3348', borderRadius: 14, padding: 16 }}>
                <div style={{ fontSize: 11, color: '#fff', fontWeight: 800, letterSpacing: 1, marginBottom: 10 }}>{headScale === 'dr4' ? 'DR4 SCORE RANGE' : 'DR SCORE RANGE'}</div>
                <div style={{ display: 'flex', gap: 2, height: 12, borderRadius: 999, overflow: 'hidden' }}>
                  {scoreRanges.map((r) => (
                    <div key={r.label} style={{ flex: 1, background: r.color, opacity: r.active ? 1 : 0.26 }} />
                  ))}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                  <span style={{ fontSize: 10, color: '#8B96AD', fontWeight: 600 }}>0</span>
                  {scoreRanges.filter(r => r.active).map(r => (
                    <span key={r.label} style={{
                      fontSize: 11, fontWeight: 800, borderRadius: 999, padding: '3px 10px',
                      background: `${r.color}1f`, color: r.color, border: `1px solid ${r.color}59`,
                    }}>{r.range} · {r.label}</span>
                  ))}
                  <span style={{ fontSize: 10, color: '#8B96AD', fontWeight: 600 }}>100</span>
                </div>
              </div>

              <div style={{ background: '#1A1208', border: '1px solid #4A3010', borderRadius: 12, padding: '10px 14px', textAlign: 'center', fontSize: 12 }}>
                <span style={{ fontWeight: 800, color: '#fff' }}>Checked on <span style={{ color: '#FF8A1E' }}>drchecker.io</span></span>
                <span style={{ color: '#8B96AD' }}> — Free Bulk Ahrefs DR Checker</span>
              </div>

              <div style={{ background: '#080D1A', border: '1px solid #232C42', borderRadius: 14, padding: 16, flex: 1 }}>
                <div style={{ fontSize: 11, color: '#8B96AD', fontWeight: 600, marginBottom: 6 }}>Result for</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#fff', marginBottom: 6 }}>🌐 {domain}</div>
                <div style={{ fontSize: 11.5, color: '#8B96AD', lineHeight: 1.6 }}>
                  {domain} has a <span style={{ color, fontWeight: 800 }}>DR of {result.dr}</span>. {drMessage}
                </div>
              </div>
            </div>
          </div>
          )}

          {hasDr4 && (
            <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
              {/* Left: both gauges with the change between them */}
              <div style={{ flex: '1 1 58%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                {[
                  { label: 'DR3', sub: 'CLASSIC', val: result.dr, c: color, scale: 'dr3' as const, isNew: false },
                  { label: 'DR4', sub: 'NEW MODEL', val: result.dr4 as number, c: dr4Color, scale: 'dr4' as const, isNew: true },
                ].map((m, i) => (
                  <div key={m.label} style={{ display: 'contents' }}>
                    {i === 1 && (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '0 6px' }}>
                        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: 1.5, color: '#8B96AD', marginBottom: 6 }}>CHANGE</div>
                        <div style={{
                          fontSize: 18, fontWeight: 900, borderRadius: 12, padding: '8px 12px',
                          background: dr4Delta > 0 ? '#0E2418' : dr4Delta < 0 ? '#2A1115' : '#141B2E',
                          border: `1px solid ${dr4Delta > 0 ? '#1E5A38' : dr4Delta < 0 ? '#5A1E26' : '#232C42'}`,
                          color: dr4Delta > 0 ? '#22C55E' : dr4Delta < 0 ? '#EF4444' : '#8B96AD',
                        }}>{dr4Delta > 0 ? '+' : ''}{dr4Delta}</div>
                      </div>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <span style={{ fontSize: 13, fontWeight: 900, color: m.c }}>{m.label}</span>
                        <span style={{
                          fontSize: 9, fontWeight: 700, letterSpacing: 0.5, borderRadius: 6, padding: '2px 6px',
                          background: m.isNew ? '#2A1A08' : '#141B2E',
                          border: `1px solid ${m.isNew ? '#6B4411' : '#232C42'}`,
                          color: m.isNew ? '#FFA94D' : '#8B96AD',
                        }}>{m.sub}</span>
                      </div>
                      <DRSpeedometer score={m.val} size={172} animated={false} scale={m.scale} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Right: the details */}
              <div style={{ flex: '1 1 42%', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#fff' }}>🌐 {domain}</div>

                <div style={{ display: 'flex', gap: 10 }}>
                  {[
                    { k: 'DR3', v: result.dr, c: color, band: rating },
                    { k: 'DR4', v: result.dr4 as number, c: dr4Color, band: dr4Rating },
                  ].map(x => (
                    <div key={x.k} style={{ flex: 1, borderRadius: 12, padding: '10px 12px', background: `${x.c}14`, border: `1px solid ${x.c}3d` }}>
                      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1, color: '#8B96AD' }}>{x.k}</div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                        <span style={{ fontSize: 24, fontWeight: 900, color: x.c }}>{x.v}</span>
                        <span style={{ fontSize: 11, fontWeight: 700, color: x.c }}>{x.band}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ fontSize: 12, color: '#8B96AD', lineHeight: 1.6 }}>{drMessage}</div>

                <div style={{ background: '#1A1208', border: '1px solid #4A3010', borderRadius: 10, padding: '8px 12px', textAlign: 'center', fontSize: 12 }}>
                  <span style={{ fontWeight: 800, color: '#fff' }}>Checked on <span style={{ color: '#FF8A1E' }}>drchecker.io</span></span>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
