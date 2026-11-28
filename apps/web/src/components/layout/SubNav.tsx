import React from 'react';
import { NavLink } from 'react-router-dom';

export interface SubNavItem {
  label: string;
  to: string;
}

/** Tabs that join related pages under one sidebar entry (e.g. Leads · Clients · Boards). Each tab is its own route. */
export const SubNav: React.FC<{ items: SubNavItem[]; label: string }> = ({ items, label }) => (
  <nav aria-label={label} className="mb-5 flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1">
    {items.map(i => (
      <NavLink
        key={i.to}
        to={i.to}
        end
        className={({ isActive }) =>
          `whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            isActive ? 'bg-accent-soft font-semibold text-accent' : 'text-text-muted hover:bg-surface-2 hover:text-text'
          }`
        }
      >
        {i.label}
      </NavLink>
    ))}
  </nav>
);

/** The groups, in one place so every page of a group shows the same tabs. */
export const SUBNAV = {
  leads: [
    { label: 'Leads', to: '/leads' },
    { label: 'Clients', to: '/clients' },
    { label: 'Boards', to: '/boards' },
  ],
  analytics: [
    { label: 'Analytics', to: '/analytics' },
    { label: 'Custom dashboards', to: '/dashboards' },
  ],
  channels: [
    { label: 'WhatsApp', to: '/whatsapp' },
    { label: 'Instagram & Messenger', to: '/channels' },
  ],
  agents: [
    { label: 'Agents', to: '/agents' },
    { label: 'Tools', to: '/tools' },
    { label: 'Forms', to: '/forms' },
  ],
  flows: [
    { label: 'Flows', to: '/flows' },
    { label: 'Executions', to: '/executions' },
    { label: 'Classic workflows', to: '/workflows' },
  ],
  settings: [
    { label: 'Settings', to: '/settings' },
    { label: 'Webhook logs', to: '/webhook-logs' },
  ],
} satisfies Record<string, SubNavItem[]>;
