import type { ProjectStatus, TaskStatus, TaskPriority, Role, LeaveStatus } from '../types';

export function roleLabel(role: Role): string {
  if (role === 'Project_Manager') return 'Project Manager';
  if (role === 'Coordinator') return 'Project Officer';
  return role;
}

export function roleBadgeClass(role: Role): string {
  if (role === 'Admin') return 'bg-charcoal text-cream border border-golden/40';
  if (role === 'Project_Manager') return 'bg-saffron text-white';
  return 'bg-golden text-charcoal';
}

export function projectStatusBadgeClass(status: ProjectStatus): string {
  if (status === 'Completed') return 'bg-charcoal text-white';
  if (status === 'Ongoing') return 'bg-cream text-saffron border border-saffron/40';
  return 'bg-cream text-golden border border-golden/40';
}

export function taskStatusBadgeClass(status: TaskStatus): string {
  if (status === 'Completed') return 'bg-charcoal text-white';
  if (status === 'In_Progress') return 'bg-saffron text-white';
  return 'bg-cream text-muted border border-border';
}

export function taskStatusDisplay(status: TaskStatus): string {
  return status === 'In_Progress' ? 'In Progress' : status;
}

export function priorityBadgeClass(priority: TaskPriority): string {
  if (priority === 'High') return 'bg-cream text-saffron border border-saffron/40';
  if (priority === 'Medium') return 'bg-cream text-golden border border-golden/40';
  return 'bg-inputbg text-muted';
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function durationDays(start: string | null | undefined, end: string | null | undefined): number | null {
  if (!start || !end) return null;
  const s = new Date(start + (start.length === 10 ? 'T00:00:00' : ''));
  const e = new Date(end + (end.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
  const days = Math.round((e.getTime() - s.getTime()) / 86_400_000) + 1;
  return days > 0 ? days : null;
}

export function progressPercent(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((completed / total) * 100);
}

export function leaveStatusBadgeClass(status: LeaveStatus): string {
  if (status === 'Approved') return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  if (status === 'Rejected') return 'bg-red-50 text-red-700 border border-red-200';
  return 'bg-cream text-saffron border border-saffron/40';
}