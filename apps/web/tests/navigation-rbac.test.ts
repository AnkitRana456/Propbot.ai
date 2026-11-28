import { describe, it, expect } from 'vitest';
import { NAVIGATION_ITEMS, isNavVisible } from '../src/config/navigation.js';

describe('Navigation & RBAC Filtering', () => {
  it('defines every navigation item, with the daily workspace first', () => {
    expect(NAVIGATION_ITEMS.length).toBeGreaterThanOrEqual(16);
    expect(NAVIGATION_ITEMS.slice(0, 7).map(i => i.section)).toEqual(Array(7).fill('CORE'));
    expect(new Set(NAVIGATION_ITEMS.map(i => i.path)).size).toBe(NAVIGATION_ITEMS.length);
    const labels = NAVIGATION_ITEMS.map(i => i.label);
    expect(labels).toContain('Overview');
    expect(labels).toContain('Chatbots');
    expect(labels).toContain('Channels');
    expect(labels).toContain('Leads');
    expect(labels).toContain('Properties');
    expect(labels).toContain('Appointments');
    expect(labels).toContain('Approvals');
    expect(labels).toContain('Analytics');
    expect(labels).toContain('Flows');
    expect(labels).toContain('Campaigns');
    expect(labels).toContain('Users');
    expect(labels).toContain('Subscription');
    expect(labels).toContain('Settings');
    expect(labels).toContain('Help & Support');
  });

  it('keeps every page that left the sidebar reachable as a tab of its parent entry', () => {
    const also = (label: string) => NAVIGATION_ITEMS.find(i => i.label === label)?.also ?? [];
    expect(also('Leads')).toEqual(expect.arrayContaining(['/clients', '/boards']));
    expect(also('Analytics')).toContain('/dashboards');
    expect(also('Channels')).toContain('/channels');
    expect(also('AI Agents')).toEqual(expect.arrayContaining(['/tools', '/forms']));
    expect(also('Flows')).toEqual(expect.arrayContaining(['/executions', '/workflows']));
    expect(also('Settings')).toContain('/webhook-logs');
    expect(NAVIGATION_ITEMS.length).toBeLessThanOrEqual(23);
  });

  it('allows company_admin to see all navigation items', () => {
    const visible = NAVIGATION_ITEMS.filter(item => isNavVisible('company_admin', item));
    expect(visible).toHaveLength(NAVIGATION_ITEMS.length);
  });

  it('allows ps-owner to see all navigation items', () => {
    const visible = NAVIGATION_ITEMS.filter(item => isNavVisible('ps-owner', item));
    expect(visible).toHaveLength(NAVIGATION_ITEMS.length);
  });

  it('allows sales_manager to see chatbots, leads, properties, appointments, contacts, workflows, campaigns, and analytics', () => {
    const visible = NAVIGATION_ITEMS.filter(item => isNavVisible('sales_manager', item));
    const labels = visible.map(i => i.label);

    expect(labels).toContain('Overview');
    expect(labels).toContain('Chatbots');
    expect(labels).toContain('Channels');
    expect(labels).toContain('Leads');
    expect(labels).toContain('Properties');
    expect(labels).toContain('Appointments');
    expect(labels).toContain('Approvals');
    expect(labels).toContain('Analytics');
    expect(labels).toContain('Flows');
    expect(labels).toContain('Campaigns');
    expect(labels).toContain('Help & Support');

    expect(labels).toContain('Users');
    expect(labels).not.toContain('Subscription');
    expect(labels).not.toContain('Settings');
    expect(labels).not.toContain('Webhook Logs');
  });

  it('restricts agent role to leads, contacts, properties, appointments, dashboard, and support', () => {
    const visible = NAVIGATION_ITEMS.filter(item => isNavVisible('agent', item));
    const labels = visible.map(i => i.label);

    expect(labels).toContain('Overview');
    expect(labels).toContain('Leads');
    expect(labels).toContain('Properties');
    expect(labels).toContain('Appointments');
    expect(labels).toContain('Help & Support');

    expect(labels).not.toContain('Approvals');
    expect(labels).not.toContain('Chatbots');
    expect(labels).not.toContain('Channels');
    expect(labels).not.toContain('Analytics');
    expect(labels).not.toContain('Users');
    expect(labels).not.toContain('Subscription');
    expect(labels).not.toContain('Settings');
    expect(labels).not.toContain('Webhook Logs');
  });

  it('restricts viewer role to read-only views', () => {
    const visible = NAVIGATION_ITEMS.filter(item => isNavVisible('viewer', item));
    const labels = visible.map(i => i.label);

    expect(labels).toContain('Overview');
    expect(labels).toContain('Analytics');
    expect(labels).toContain('Properties');
    expect(labels).toContain('Help & Support');

    expect(labels).not.toContain('Approvals');
    expect(labels).not.toContain('Users');
    expect(labels).not.toContain('Subscription');
    expect(labels).not.toContain('Settings');
    expect(labels).not.toContain('Chatbots');
    expect(labels).not.toContain('Channels');
  });
});
