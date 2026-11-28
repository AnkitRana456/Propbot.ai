import type { Permission, UserRole } from '@propbot/shared';
import { hasPermission } from '@propbot/shared';
import {
  BarChart3,
  Bot,
  Building2,
  Calendar,
  CreditCard,
  Database,
  GitBranch,
  HelpCircle,
  Inbox as InboxIcon,
  LayoutDashboard,
  ListTodo,
  Megaphone,
  MessageSquare,
  PhoneCall,
  Radio,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

/** Sidebar groups. CORE is the daily workspace; the rest can be collapsed. */
export type NavSection = 'CORE' | 'ENGAGE' | 'SELL' | 'GROW' | 'ADMIN';

export const NAV_SECTION_LABEL: Record<NavSection, string> = {
  CORE: 'Workspace',
  ENGAGE: 'Conversations & AI',
  SELL: 'Sales',
  GROW: 'Automation',
  ADMIN: 'Admin',
};

export interface NavItemConfig {
  label: string;
  path: string;
  icon: LucideIcon;
  section: NavSection;
  badge?: string;
  requiredPermission?: Permission;
  /** Other pages shown as tabs of this entry; the entry stays highlighted on them. */
  also?: string[];
}

export const NAVIGATION_ITEMS: NavItemConfig[] = [
  // Workspace: the screens used every day
  { label: 'Overview', path: '/dashboard', icon: LayoutDashboard, section: 'CORE' },
  { label: 'Leads', path: '/leads', icon: Users, section: 'CORE', requiredPermission: 'view_leads', also: ['/clients', '/boards'] },
  { label: 'Appointments', path: '/appointments', icon: Calendar, section: 'CORE', requiredPermission: 'view_leads' },
  { label: 'Tasks', path: '/tasks', icon: ListTodo, section: 'CORE', requiredPermission: 'view_leads' },
  { label: 'Chatbots', path: '/chatbots', icon: Bot, section: 'CORE', requiredPermission: 'manage_chatbots' },
  { label: 'Channels', path: '/whatsapp', icon: MessageSquare, section: 'CORE', requiredPermission: 'manage_chatbots', also: ['/channels'] },
  { label: 'Analytics', path: '/analytics', icon: BarChart3, section: 'CORE', requiredPermission: 'view_analytics', also: ['/dashboards'] },

  // Conversations and AI
  { label: 'Inbox', path: '/inbox', icon: InboxIcon, section: 'ENGAGE', requiredPermission: 'view_leads' },
  { label: 'Voice', path: '/voice', icon: PhoneCall, section: 'ENGAGE', requiredPermission: 'manage_chatbots' },
  { label: 'AI Agents', path: '/agents', icon: Sparkles, section: 'ENGAGE', requiredPermission: 'manage_chatbots', also: ['/tools', '/forms'] },

  // Sales
  { label: 'Properties', path: '/properties', icon: Building2, section: 'SELL', requiredPermission: 'view_inventory' },
  { label: 'Lead sources', path: '/lead-sources', icon: Radio, section: 'SELL', requiredPermission: 'manage_chatbots' },
  { label: 'Campaigns', path: '/campaigns', icon: Megaphone, section: 'SELL', requiredPermission: 'manage_chatbots' },
  { label: 'Segments', path: '/data', icon: Database, section: 'SELL', requiredPermission: 'view_leads' },
  { label: 'Buyer payments', path: '/billing', icon: Wallet, section: 'SELL', requiredPermission: 'manage_billing' },

  // Automation
  { label: 'Flows', path: '/flows', icon: GitBranch, section: 'GROW', requiredPermission: 'manage_workflows', also: ['/executions', '/workflows'] },

  // Admin
  { label: 'Approvals', path: '/approvals', icon: UserCheck, section: 'ADMIN', requiredPermission: 'approve_ai_actions' },
  { label: 'Users', path: '/users', icon: Users, section: 'ADMIN', requiredPermission: 'manage_users' },
  { label: 'Subscription', path: '/subscription', icon: CreditCard, section: 'ADMIN', requiredPermission: 'manage_billing' },
  { label: 'Security & compliance', path: '/controls', icon: ShieldCheck, section: 'ADMIN', requiredPermission: 'manage_settings' },
  { label: 'Settings', path: '/settings', icon: Settings, section: 'ADMIN', requiredPermission: 'manage_settings', also: ['/webhook-logs'] },
  { label: 'Help & Support', path: '/help', icon: HelpCircle, section: 'ADMIN' },
];

export function isNavVisible(role: UserRole, item: NavItemConfig): boolean {
  if (role === 'ps-owner') {
    return true;
  }
  if (!item.requiredPermission) {
    return true;
  }
  return hasPermission(role, item.requiredPermission);
}

/** Breadcrumb trail for a path: section name, then the page. Falls back to the first path segment. */
export function breadcrumbFor(pathname: string): Array<{ label: string; to?: string }> {
  const under = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
  const item = NAVIGATION_ITEMS.find(i => under(i.path)) ?? NAVIGATION_ITEMS.find(i => i.also?.some(under));
  if (!item) {
    const first = pathname.split('/').filter(Boolean)[0];
    return first ? [{ label: first.replace(/-/g, ' ').replace(/^\w/, c => c.toUpperCase()) }] : [{ label: 'Overview' }];
  }
  const trail: Array<{ label: string; to?: string }> = [];
  if (item.section !== 'CORE') trail.push({ label: NAV_SECTION_LABEL[item.section] });
  // a page shown as a tab of this entry (e.g. /clients under Leads) is named after its own path, not "Details"
  const tab = item.also?.find(p => pathname === p || pathname.startsWith(`${p}/`));
  if (tab) {
    trail.push({ label: item.label, to: item.path });
    trail.push({ label: tab.slice(1).replace(/-/g, ' ').replace(/^\w/, c => c.toUpperCase()) });
    return trail;
  }
  const deeper = pathname !== item.path;
  trail.push({ label: item.label, to: deeper ? item.path : undefined });
  if (deeper) trail.push({ label: 'Details' });
  return trail;
}
