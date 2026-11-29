import { DRRating, UserPlan } from '@/types'

export function getDRRating(score: number): DRRating {
  if (score >= 70) return 'Excellent'
  if (score >= 50) return 'Good'
  if (score >= 30) return 'Fair'
  return 'Poor'
}

export function getDRColor(score: number): string {
  if (score >= 70) return '#22c55e'
  if (score >= 50) return '#3b82f6'
  if (score >= 30) return '#f59e0b'
  return '#ef4444'
}

// ===== Ahrefs DR4 scale =====
// DR4 is a rebuilt model, not a re-tuning of DR3 — Ahrefs restated ratings for
// a very large share of the web, so scores move and the old four-band scale is
// too coarse to describe them. DR4 therefore gets its own ten bands.
export interface DR4Band {
  min: number
  max: number
  label: string
  color: string
  blurb: string
}

export const DR4_BANDS: DR4Band[] = [
  { min: 0,  max: 9,   label: 'Poor',        color: '#EF4444', blurb: 'Almost no link authority yet.' },
  { min: 10, max: 19,  label: 'Fair',        color: '#F97316', blurb: 'Early signs of a backlink profile.' },
  { min: 20, max: 29,  label: 'Good',        color: '#F59E0B', blurb: 'A real profile is forming.' },
  { min: 30, max: 39,  label: 'Strong',      color: '#EAB308', blurb: 'Competitive in low-difficulty niches.' },
  { min: 40, max: 49,  label: 'Best',        color: '#A3E635', blurb: 'Holds its own against most mid-tier sites.' },
  { min: 50, max: 59,  label: 'Impressive',  color: '#22C55E', blurb: 'Established authority with quality links.' },
  // Brilliant uses chess.com's brilliant-move teal.
  { min: 60, max: 69,  label: 'Brilliant',   color: '#26C2A3', blurb: 'Well above the typical site in any niche.' },
  { min: 70, max: 79,  label: 'Excellent',   color: '#06B6D4', blurb: 'A genuinely authoritative domain.' },
  { min: 80, max: 89,  label: 'Outstanding', color: '#3B82F6', blurb: 'Among the strongest sites on the web.' },
  { min: 90, max: 100, label: 'Elite',       color: '#8B5CF6', blurb: 'Top-of-the-web authority.' },
]

export function getDR4Band(score: number): DR4Band {
  const s = Math.max(0, Math.min(100, Math.round(score)))
  return DR4_BANDS.find(b => s >= b.min && s <= b.max) ?? DR4_BANDS[0]
}

export function getDR4Rating(score: number): string { return getDR4Band(score).label }
export function getDR4Color(score: number): string { return getDR4Band(score).color }

/** Picks the right scale for whichever model a score came from. */
export function ratingFor(score: number, scale: 'dr3' | 'dr4'): string {
  return scale === 'dr4' ? getDR4Rating(score) : getDRRating(score)
}
export function colorFor(score: number, scale: 'dr3' | 'dr4'): string {
  return scale === 'dr4' ? getDR4Color(score) : getDRColor(score)
}

export function getDRLabel(score: number): string {
  if (score >= 70) return 'Excellent'
  if (score >= 50) return 'Good'
  if (score >= 30) return 'Fair'
  return 'Poor'
}

export function getDRDescription(domain: string, score: number): string {
  const rating = getDRRating(score)
  const descriptions = {
    Excellent: `${domain} has a DR of ${score}. This is a top-tier rating — it suggests an outstanding backlink profile with high-authority referring domains.`,
    Good: `${domain} has a DR of ${score}. This is a solid rating — the site has a healthy backlink profile with good domain authority.`,
    Fair: `${domain} has a DR of ${score}. This is a moderate rating — there is room to grow the backlink profile and domain authority.`,
    Poor: `${domain} has a DR of ${score}. This is a low rating — the site is relatively new or has limited backlinks. Focus on building quality links.`,
  }
  return descriptions[rating]
}

export interface CheckLimits {
  maxDomainsPerRun: number
  maxRunsPerDay: number | null // null = unlimited
  label: string
}

export function getPlanLimits(plan: UserPlan | null): CheckLimits {
  if (!plan) {
    return { maxDomainsPerRun: 3, maxRunsPerDay: null, label: 'Guest' }
  }
  if (plan === 'pro') {
    return { maxDomainsPerRun: 1000, maxRunsPerDay: null, label: 'Pro' }
  }
  return { maxDomainsPerRun: 100, maxRunsPerDay: 10, label: 'Free' }
}

export function cleanDomain(input: string): string {
  try {
    let domain = input.trim().toLowerCase()
    if (!domain.startsWith('http')) {
      domain = 'https://' + domain
    }
    const url = new URL(domain)
    return url.hostname.replace(/^www\./, '')
  } catch {
    return input.trim().toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, '').split('/')[0]
  }
}

export function formatNumber(num: number): string {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M'
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K'
  return num.toString()
}

export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ')
}
