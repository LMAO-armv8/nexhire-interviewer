import { Activity, BarChart3, Bot, Briefcase, Building2, ClipboardCheck, CreditCard, LayoutDashboard, type LucideIcon, ScrollText, Settings, Sparkles, Star, UserCog, Users } from 'lucide-react'
import type { Role } from '@app/contracts'

export interface NavItem { label: string; href: string; icon: LucideIcon; /** Other addresses that belong to it. */ also?: string }
export interface NavGroup { title: string; items: NavItem[] }
export type StaffRole = Exclude<Role, 'CANDIDATE'>

export const NAVIGATION: Record<StaffRole, NavGroup[]> = {
  RECRUITER: [
    { title: 'Workspace', items: [
      { label: 'Overview', href: '/admin/dashboard', icon: LayoutDashboard },
      { label: 'Jobs', href: '/admin/jobs', icon: Briefcase },
    ] },
    { title: 'Hiring', items: [
      { label: 'Candidates', href: '/admin/candidates', icon: Users, also: '/admin/applications' },
      { label: 'AI interviews', href: '/admin/ai-interviews', icon: Bot },
      { label: 'Interview results', href: '/admin/results', icon: ClipboardCheck },
      { label: 'Shortlisted', href: '/admin/shortlisted', icon: Star },
      { label: 'Talent', href: '/admin/talent', icon: Sparkles },
    ] },
    { title: 'Account', items: [{ label: 'Settings', href: '/admin/settings', icon: Settings }] },
  ],
  PLATFORM_ADMIN: [
    { title: 'Platform', items: [
      { label: 'Overview', href: '/admin/dashboard', icon: LayoutDashboard },
      { label: 'Organizations', href: '/admin/organizations', icon: Building2 },
      { label: 'Recruiters', href: '/admin/recruiters', icon: UserCog },
      { label: 'Candidates', href: '/admin/people', icon: Users },
      { label: 'Jobs', href: '/admin/all-jobs', icon: Briefcase },
    ] },
    { title: 'Interviews', items: [
      { label: 'AI interviews', href: '/admin/interviews', icon: Activity },
      { label: 'Analytics', href: '/admin/analytics', icon: BarChart3 },
    ] },
    { title: 'Administration', items: [
      { label: 'Plans', href: '/admin/plans', icon: CreditCard },
      { label: 'Audit log', href: '/admin/audit', icon: ScrollText },
      { label: 'Settings', href: '/admin/settings', icon: Settings },
    ] },
  ],
}

const inside = (path: string, base: string) => path === base || path.startsWith(`${base}/`)
export const isCurrent = (item: NavItem, path: string) => inside(path, item.href) || (item.also !== undefined && inside(path, item.also))
