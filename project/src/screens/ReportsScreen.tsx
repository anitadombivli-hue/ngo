import { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Printer,
  BarChart3,
  ClipboardList,
  FolderCheck,
  Flame,
  Layers,
  Building2,
  CalendarRange,
  AlertCircle,
  BarChart2,
} from 'lucide-react';
import { useAuth } from '../auth';
import { OrgLogo } from '../components/OrgLogo';
import type { Project } from '../types';
import { api } from '../api';

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ||
  'https://sevavardhini-backend.onrender.com/api';

type ReportSlug =
  | 'project-summary'
  | 'task-status'
  | 'completed-projects'
  | 'priority'
  | 'by-domain'
  | 'funders'
  | 'monthly-activity';

interface ReportConfig {
  slug: ReportSlug;
  label: string;
  adminOnly: boolean;
  icon: typeof BarChart3;
  filters: ('project_id' | 'status' | 'priority' | 'date_range')[];
  dateLabel?: string;
}

const REPORTS: ReportConfig[] = [
  {
    slug: 'project-summary',
    label: 'Project Summary Report',
    adminOnly: false,
    icon: BarChart3,
    filters: [],
  },
  {
    slug: 'task-status',
    label: 'Task Status Report',
    adminOnly: false,
    icon: ClipboardList,
    filters: ['project_id', 'status'],
  },
  {
    slug: 'completed-projects',
    label: 'Completed Project Report',
    adminOnly: false,
    icon: FolderCheck,
    filters: [],
  },
  {
    slug: 'priority',
    label: 'Priority Report',
    adminOnly: false,
    icon: Flame,
    filters: ['priority', 'status', 'date_range'],
    dateLabel: 'Task Deadline',
  },
  {
    slug: 'by-domain',
    label: 'Projects by Domain Report',
    adminOnly: true,
    icon: Layers,
    filters: ['status', 'date_range'],
    dateLabel: 'Project Start Date',
  },
  {
    slug: 'funders',
    label: 'Funder Report',
    adminOnly: true,
    icon: Building2,
    filters: ['status', 'date_range'],
    dateLabel: 'Project Start Date',
  },
  {
    slug: 'monthly-activity',
    label: 'Monthly Activity Report',
    adminOnly: true,
    icon: CalendarRange,
    filters: ['date_range'],
    dateLabel: 'Activity Period',
  },
];

interface ReportApiResponse {
  success: boolean;
  generated_at: string;
  summary: Record<string, unknown>;
  count: number;
  rows: Record<string, unknown>[];
  message?: string;
  error?: string;
}

function getAuthToken(): string | null {
  for (const key of ['token', 'auth_token', 'sevavardhini_token', 'jwt']) {
    const val = localStorage.getItem(key);
    if (val) return val;
  }
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    const v = k ? localStorage.getItem(k) : null;
    if (v && v.startsWith('eyJ')) return v;
    if (v && v.startsWith('{')) {
      try {
        const parsed = JSON.parse(v);
        if (typeof parsed?.token === 'string') return parsed.token;
      } catch {
        // ignore non-JSON storage entries
      }
    }
  }
  return null;
}

function formatDate(d: unknown): string {
  if (!d || typeof d !== 'string') return '—';
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return d;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function humanizeKey(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function ReportGraphPanel({
  slug,
  label,
  rows,
}: {
  slug: ReportSlug;
  label: string;
  rows: Record<string, unknown>[];
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-border/70 bg-white p-6 text-center text-sm text-muted">
        No records available to generate a graph for {label}.
      </div>
    );
  }

  // 1 & 3: Project Summary & Completed Projects -> Completion % per project
  if (slug === 'project-summary' || slug === 'completed-projects') {
    return (
      <div className="rounded-2xl border border-border/70 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-heading font-semibold text-charcoal flex items-center gap-2">
              <BarChart2 size={18} className="text-[#001CE8]" />
              <span>{label} — Completion Chart</span>
            </h3>
            <p className="text-xs text-muted">Task completion percentage across listed projects.</p>
          </div>
          <span className="text-xs font-sans font-semibold text-muted tabular-nums">
            {rows.length} projects
          </span>
        </div>

        <div className="space-y-3">
          {rows.map((r, idx) => {
            const pct = Math.min(100, Math.max(0, Number(r.completion_percentage ?? 0)));
            const done = Number(r.completed_tasks ?? 0);
            const total = Number(r.total_tasks ?? 0);
            return (
              <div key={String(r.pro_id ?? idx)} className="space-y-1">
                <div className="flex items-center justify-between text-xs sm:text-sm gap-2">
                  <span className="font-medium text-charcoal truncate">
                    {String(r.pro_title ?? '—')}
                  </span>
                  <span className="font-sans font-semibold text-charcoal tabular-nums shrink-0">
                    {pct}%{' '}
                    <span className="text-xs text-muted font-normal">
                      ({done}/{total} tasks)
                    </span>
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-cream overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      pct === 100 ? 'bg-emerald-500' : 'bg-[#001CE8]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 2: Task Status Report -> Distribution by task_status
  if (slug === 'task-status') {
    const groups = [
      { key: 'Completed', label: 'Completed', color: '#10B981' },
      { key: 'In_Progress', label: 'In Progress', color: '#001CE8' },
      { key: 'Pending', label: 'Pending', color: '#F9B233' },
    ];
    const total = rows.length;
    return (
      <div className="rounded-2xl border border-border/70 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-heading font-semibold text-charcoal flex items-center gap-2">
              <BarChart2 size={18} className="text-[#001CE8]" />
              <span>Task Status Distribution</span>
            </h3>
            <p className="text-xs text-muted">Breakdown of filtered tasks by current status.</p>
          </div>
          <span className="text-xs font-sans font-semibold text-muted tabular-nums">
            {total} tasks
          </span>
        </div>

        <div className="space-y-3">
          {groups.map((g) => {
            const count = rows.filter((r) => String(r.task_status) === g.key).length;
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <div key={g.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-medium text-charcoal">{g.label}</span>
                  <span className="font-sans font-semibold text-charcoal tabular-nums">
                    {count} <span className="text-xs text-muted font-normal">({pct}%)</span>
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-cream overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, backgroundColor: g.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 4: Priority Report -> Distribution by task_priority
  if (slug === 'priority') {
    const groups = [
      { key: 'High', label: 'High Priority', color: '#EF4444' },
      { key: 'Medium', label: 'Medium Priority', color: '#F97316' },
      { key: 'Low', label: 'Low Priority', color: '#001CE8' },
    ];
    const total = rows.length;
    return (
      <div className="rounded-2xl border border-border/70 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-heading font-semibold text-charcoal flex items-center gap-2">
              <BarChart2 size={18} className="text-[#001CE8]" />
              <span>Tasks by Priority Level</span>
            </h3>
            <p className="text-xs text-muted">Count and share of tasks across priority tiers.</p>
          </div>
          <span className="text-xs font-sans font-semibold text-muted tabular-nums">
            {total} tasks
          </span>
        </div>

        <div className="space-y-3">
          {groups.map((g) => {
            const count = rows.filter((r) => String(r.task_priority) === g.key).length;
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <div key={g.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-medium text-charcoal">{g.label}</span>
                  <span className="font-sans font-semibold text-charcoal tabular-nums">
                    {count} <span className="text-xs text-muted font-normal">({pct}%)</span>
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-cream overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, backgroundColor: g.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 5 & 6: Projects by Domain & Funder Report
  if (slug === 'by-domain' || slug === 'funders') {
    return (
      <div className="rounded-2xl border border-border/70 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-heading font-semibold text-charcoal flex items-center gap-2">
              <BarChart2 size={18} className="text-[#001CE8]" />
              <span>
                {slug === 'by-domain' ? 'Completion by Domain' : 'Completion by CSR Partner'}
              </span>
            </h3>
            <p className="text-xs text-muted">Delivery rate and project volume per category.</p>
          </div>
          <span className="text-xs font-sans font-semibold text-muted tabular-nums">
            {rows.length} groups
          </span>
        </div>

        <div className="space-y-3">
          {rows.map((r, idx) => {
            const pct = Math.min(100, Math.max(0, Number(r.completion_percentage ?? 0)));
            const projCount = Number(r.total_projects ?? 0);
            return (
              <div key={String(r.group_name ?? idx)} className="space-y-1">
                <div className="flex items-center justify-between text-xs sm:text-sm gap-2">
                  <span className="font-medium text-charcoal truncate">
                    {String(r.group_name || 'Not specified')}
                  </span>
                  <span className="font-sans font-semibold text-charcoal tabular-nums shrink-0">
                    {pct}%{' '}
                    <span className="text-xs text-muted font-normal">
                      ({projCount} {projCount === 1 ? 'project' : 'projects'})
                    </span>
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-cream overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#001CE8] transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 7: Monthly Activity Report -> Grouped bars per month
  const maxVal = Math.max(
    1,
    ...rows.flatMap((r) => [
      Number(r.projects_started ?? 0),
      Number(r.tasks_created ?? 0),
      Number(r.tasks_completed ?? 0),
    ]),
  );

  return (
    <div className="rounded-2xl border border-border/70 bg-white p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-heading font-semibold text-charcoal flex items-center gap-2">
            <BarChart2 size={18} className="text-[#001CE8]" />
            <span>Monthly Activity Trend</span>
          </h3>
          <p className="text-xs text-muted">
            Comparison of projects started, tasks created, and tasks completed per month.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#001CE8]" /> Projects
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-saffron" /> Created
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Completed
          </span>
        </div>
      </div>

      <div className="space-y-4">
        {rows.map((r, idx) => {
          const started = Number(r.projects_started ?? 0);
          const created = Number(r.tasks_created ?? 0);
          const completed = Number(r.tasks_completed ?? 0);
          return (
            <div key={String(r.month ?? idx)} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="font-semibold text-charcoal">{String(r.month ?? '—')}</span>
                <span className="font-sans text-xs text-muted tabular-nums">
                  {started} started • {created} created • {completed} completed
                </span>
              </div>
              <div className="space-y-1">
                <div className="w-full h-2 rounded-full bg-cream overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#001CE8]"
                    style={{ width: `${(started / maxVal) * 100}%` }}
                  />
                </div>
                <div className="w-full h-2 rounded-full bg-cream overflow-hidden">
                  <div
                    className="h-full rounded-full bg-saffron"
                    style={{ width: `${(created / maxVal) * 100}%` }}
                  />
                </div>
                <div className="w-full h-2 rounded-full bg-cream overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${(completed / maxVal) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ReportsScreen() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';

  const visibleReports = REPORTS.filter((r) => !r.adminOnly || isAdmin);
  const [activeSlug, setActiveSlug] = useState<ReportSlug>('project-summary');
  const [showGraph, setShowGraph] = useState(false);

  // Filter states
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Report payload
  const [data, setData] = useState<ReportApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeConfig =
    visibleReports.find((r) => r.slug === activeSlug) ?? visibleReports[0];

  // Load projects for Task Status project_id dropdown
  useEffect(() => {
    api.projects
      .list()
      .then((res) => setProjects(res.projects ?? []))
      .catch(() => setProjects([]));
  }, []);

  // Reset filters when switching tabs
  const handleTabChange = (slug: ReportSlug) => {
    setActiveSlug(slug);
    setProjectId('');
    setStatus('');
    setPriority('');
    setFromDate('');
    setToDate('');
    setError(null);
  };

  // Build query string for active report
  const buildQueryString = (asCsv = false): string => {
    const params = new URLSearchParams();
    if (asCsv) params.set('format', 'csv');

    if (activeConfig.filters.includes('project_id') && projectId) {
      params.set('project_id', projectId);
    }
    if (activeConfig.filters.includes('status') && status) {
      params.set('status', status);
    }
    if (activeConfig.filters.includes('priority') && priority) {
      params.set('priority', priority);
    }
    if (activeConfig.filters.includes('date_range')) {
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
    }

    const qs = params.toString();
    return qs ? `?${qs}` : '';
  };

  // Fetch report data
  useEffect(() => {
    if (fromDate && toDate && fromDate > toDate) {
      setError('"From" date cannot be after "To" date.');
      setData(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    async function fetchReport() {
      setLoading(true);
      setError(null);
      try {
        const token = getAuthToken();
        const res = await fetch(
          `${API_BASE}/reports/${activeConfig.slug}${buildQueryString(false)}`,
          {
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          },
        );
        const json = (await res.json()) as ReportApiResponse;
        if (!res.ok || !json.success) {
          throw new Error(json.message || json.error || `Request failed (${res.status})`);
        }
        if (!cancelled) setData(json);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load report');
          setData(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchReport();
    return () => {
      cancelled = true;
    };
  }, [activeConfig.slug, projectId, status, priority, fromDate, toDate]);

  // CSV Download via ?format=csv with Authorization header
  const handleExportCsv = async () => {
    if (fromDate && toDate && fromDate > toDate) {
      setError('"From" date cannot be after "To" date.');
      return;
    }
    setExporting(true);
    try {
      const token = getAuthToken();
      const res = await fetch(
        `${API_BASE}/reports/${activeConfig.slug}${buildQueryString(true)}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );
      if (!res.ok) {
        throw new Error(`CSV export failed (${res.status})`);
      }
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${activeConfig.slug}-report.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export CSV');
    } finally {
      setExporting(false);
    }
  };

  // Flatten summary object into KPI cards
  const summaryCards = (() => {
    if (!data?.summary) return [];
    const cards: { label: string; value: string | number }[] = [];
    for (const [k, v] of Object.entries(data.summary)) {
      if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
        for (const [subK, subV] of Object.entries(v as Record<string, unknown>)) {
          cards.push({ label: `${humanizeKey(k)}: ${subK.replace('_', ' ')}`, value: String(subV ?? 0) });
        }
      } else {
        cards.push({ label: humanizeKey(k), value: String(v ?? 0) });
      }
    }
    return cards;
  })();

  const rows = data?.rows ?? [];

  return (
    <div className="space-y-6">
      {/* Print-only Letterhead */}
      <div className="hidden print:flex items-center justify-between border-b border-border pb-4 mb-4">
        <div className="flex items-center gap-3">
          <OrgLogo className="h-12 w-auto" />
          <div>
            <h1 className="text-xl font-heading font-bold text-charcoal">Sevavardhini</h1>
            <p className="text-xs text-muted">{activeConfig.label}</p>
          </div>
        </div>
        <div className="text-right text-xs text-muted">
          <div>
            Generated:{' '}
            {data?.generated_at
              ? new Date(data.generated_at).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })
              : new Date().toLocaleDateString('en-IN', { dateStyle: 'medium' })}
          </div>
          <div>Total Records: {data?.count ?? rows.length}</div>
        </div>
      </div>

      {/* Screen Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-heading font-semibold text-charcoal">Reports</h1>
          <p className="text-sm text-muted">
            {isAdmin
              ? 'Organization-wide project, task, priority, domain, funder, and monthly activity reports.'
              : 'Project summaries, task statuses, completed initiatives, and priority reports for your projects.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={() => setShowGraph((prev) => !prev)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 ${
              showGraph
                ? 'bg-[#001CE8] text-white shadow-sm'
                : 'border border-[#001CE8]/30 bg-white hover:bg-[#001CE8]/5 text-[#001CE8]'
            }`}
          >
            <BarChart2 size={16} />
            <span>{showGraph ? 'Hide Graph' : 'Generate Graph'}</span>
          </button>
          <button
            type="button"
            disabled={exporting || Boolean(error)}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-white hover:bg-cream disabled:opacity-50 text-charcoal text-sm font-medium transition-colors cursor-pointer"
          >
            <FileSpreadsheet size={16} />
            <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-saffron hover:opacity-95 text-white text-sm font-medium shadow-sm transition-opacity cursor-pointer"
          >
            <Printer size={16} />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {/* Report Selector Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border/70 pb-3 print:hidden">
        {visibleReports.map((rep) => {
          const Icon = rep.icon;
          const active = rep.slug === activeConfig.slug;
          return (
            <button
              key={rep.slug}
              type="button"
              onClick={() => handleTabChange(rep.slug)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-saffron text-white shadow-sm'
                  : 'bg-cream/60 text-muted hover:text-charcoal hover:bg-cream'
              }`}
            >
              <Icon size={15} />
              <span>{rep.label}</span>
            </button>
          );
        })}
      </div>

      {/* Filter Bar (when supported by selected report) */}
      {activeConfig.filters.length > 0 && (
        <div className="rounded-2xl border border-border/70 bg-white p-4 flex flex-wrap items-end gap-3 print:hidden">
          {activeConfig.filters.includes('project_id') && (
            <div>
              <label className="block text-[11px] font-semibold uppercase text-muted mb-1">
                Project
              </label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-charcoal"
              >
                <option value="">All Projects</option>
                {projects.map((p) => (
                  <option key={p.pro_id} value={String(p.pro_id)}>
                    {p.pro_title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeConfig.filters.includes('priority') && (
            <div>
              <label className="block text-[11px] font-semibold uppercase text-muted mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-charcoal"
              >
                <option value="">All Priorities</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          )}

          {activeConfig.filters.includes('status') && (
            <div>
              <label className="block text-[11px] font-semibold uppercase text-muted mb-1">
                Status
              </label>
              {activeConfig.slug === 'task-status' || activeConfig.slug === 'priority' ? (
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-charcoal"
                >
                  <option value="">
                    {activeConfig.slug === 'priority' ? 'Open Tasks (Default)' : 'All Statuses'}
                  </option>
                  <option value="Pending">Pending</option>
                  <option value="In_Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              ) : (
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-charcoal"
                >
                  <option value="">All Project Statuses</option>
                  <option value="Planning">Planning</option>
                  <option value="Ongoing">Ongoing</option>
                  <option value="Completed">Completed</option>
                </select>
              )}
            </div>
          )}

          {activeConfig.filters.includes('date_range') && (
            <>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted mb-1">
                  From ({activeConfig.dateLabel})
                </label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-charcoal"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted mb-1">
                  To ({activeConfig.dateLabel})
                </label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-charcoal"
                />
              </div>
            </>
          )}

          {(projectId || status || priority || fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setProjectId('');
                setStatus('');
                setPriority('');
                setFromDate('');
                setToDate('');
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-medium text-muted hover:text-charcoal hover:bg-cream cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Cards from `data.summary` */}
      {!loading && !error && summaryCards.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {summaryCards.map((c) => (
            <div key={c.label} className="rounded-2xl border border-border/70 bg-white p-4">
              <span className="text-xs text-muted font-medium">{c.label}</span>
              <p className="text-2xl font-heading font-semibold text-charcoal mt-1">{c.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Generated Graph Panel (toggled via "Generate Graph" button, also visible when printing PDF) */}
      {showGraph && !loading && !error && (
        <ReportGraphPanel
          slug={activeConfig.slug}
          label={activeConfig.label}
          rows={rows}
        />
      )}

      {/* Report Data Table */}
      <div className="rounded-2xl border border-border/70 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border/70 bg-cream/40 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-heading font-semibold text-charcoal">
            {activeConfig.label}
          </h2>
          <div className="text-xs text-muted">
            {loading ? 'Loading...' : `${data?.count ?? rows.length} records`}
            {data?.generated_at && (
              <span className="ml-2">
                - Generated {new Date(data.generated_at).toLocaleTimeString('en-IN', { timeStyle: 'short' })}
              </span>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-14 text-center text-sm text-muted">Loading report data...</div>
        ) : rows.length === 0 ? (
          <div className="py-14 text-center text-sm text-muted">
            No records found for this report.
          </div>
        ) : (
          <div className="overflow-x-auto">
            {/* 1 & 3: Project Summary & Completed Projects */}
            {(activeConfig.slug === 'project-summary' ||
              activeConfig.slug === 'completed-projects') && (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/70 bg-cream/20 text-xs uppercase text-muted">
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-4">Domain &amp; Funder</th>
                    <th className="py-3 px-4">Manager &amp; Coordinators</th>
                    <th className="py-3 px-4">Timeline</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Tasks</th>
                    <th className="py-3 px-4">Completion</th>
                    <th className="py-3 px-4">Last Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {rows.map((r, idx) => {
                    const pct = Number(r.completion_percentage ?? 0);
                    return (
                      <tr key={String(r.pro_id ?? idx)} className="hover:bg-cream/20">
                        <td className="py-3 px-4 font-medium text-charcoal">
                          {String(r.pro_title ?? '—')}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-medium text-charcoal">
                            {String(r.pro_domain ?? '—')}
                          </div>
                          <div className="text-muted">
                            {r.pro_funder ? `CSR: ${String(r.pro_funder)}` : 'Not specified'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-medium text-charcoal">
                            {String(r.manager_name ?? '—')}
                          </div>
                          <div className="text-muted">
                            {Array.isArray(r.coordinators)
                              ? r.coordinators.join(', ') || 'No coordinators'
                              : String(r.coordinators || 'No coordinators')}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-muted">
                          <div>
                            {formatDate(r.start_date)} – {formatDate(r.end_date)}
                          </div>
                          <div className="font-medium text-charcoal">
                            ({String(r.duration_days ?? '—')} days)
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-cream text-charcoal">
                            {String(r.pro_status ?? '—')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-charcoal">
                          {String(r.completed_tasks ?? 0)}/{String(r.total_tasks ?? 0)} done
                          <span className="block text-muted">
                            ({String(r.pending_tasks ?? 0)} pending)
                          </span>
                        </td>
                        <td className="py-3 px-4 w-32">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-cream overflow-hidden">
                              <div
                                className="h-full bg-saffron rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-xs font-semibold text-charcoal">{pct}%</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-muted">
                          {formatDate(r.last_updated)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* 2 & 4: Task Status & Priority Reports */}
            {(activeConfig.slug === 'task-status' || activeConfig.slug === 'priority') && (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/70 bg-cream/20 text-xs uppercase text-muted">
                    <th className="py-3 px-4">Task Title</th>
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-4">Assigned Coordinator</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Deadline</th>
                    <th className="py-3 px-4">Overdue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {rows.map((r, idx) => {
                    const overdue = Number(r.days_overdue ?? 0);
                    return (
                      <tr key={String(r.task_id ?? idx)} className="hover:bg-cream/20">
                        <td className="py-3 px-4 font-medium text-charcoal">
                          {String(r.task_title ?? '—')}
                        </td>
                        <td className="py-3 px-4 text-xs text-muted">
                          {String(r.pro_title ?? '—')}
                        </td>
                        <td className="py-3 px-4 text-charcoal">
                          {String(r.assigned_to_name || 'Unassigned')}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                              r.task_priority === 'High'
                                ? 'bg-red-100 text-red-700'
                                : r.task_priority === 'Medium'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {String(r.task_priority ?? '—')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-charcoal">
                          {String(r.task_status ?? '—').replace('_', ' ')}
                        </td>
                        <td className="py-3 px-4 text-xs text-muted">{formatDate(r.deadline)}</td>
                        <td className="py-3 px-4 text-xs">
                          {overdue > 0 ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full font-semibold bg-red-100 text-red-700">
                              {overdue} {overdue === 1 ? 'day' : 'days'} overdue
                            </span>
                          ) : (
                            <span className="text-muted">On track</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* 5 & 6: Projects by Domain & Funder Reports */}
            {(activeConfig.slug === 'by-domain' || activeConfig.slug === 'funders') && (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/70 bg-cream/20 text-xs uppercase text-muted">
                    <th className="py-3 px-4">
                      {activeConfig.slug === 'by-domain' ? 'Domain' : 'Funder / CSR Partner'}
                    </th>
                    <th className="py-3 px-4">Total Projects</th>
                    <th className="py-3 px-4">Planning</th>
                    <th className="py-3 px-4">Ongoing</th>
                    <th className="py-3 px-4">Completed</th>
                    <th className="py-3 px-4">Tasks (Done / Total)</th>
                    <th className="py-3 px-4">Completion</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {rows.map((r, idx) => {
                    const pct = Number(r.completion_percentage ?? 0);
                    return (
                      <tr key={String(r.group_name ?? idx)} className="hover:bg-cream/20">
                        <td className="py-3 px-4 font-medium text-charcoal">
                          {String(r.group_name || 'Not specified')}
                        </td>
                        <td className="py-3 px-4 font-semibold text-charcoal">
                          {String(r.total_projects ?? 0)}
                        </td>
                        <td className="py-3 px-4 text-muted">{String(r.planning ?? 0)}</td>
                        <td className="py-3 px-4 text-amber-700 font-medium">
                          {String(r.ongoing ?? 0)}
                        </td>
                        <td className="py-3 px-4 text-emerald-700 font-medium">
                          {String(r.completed ?? 0)}
                        </td>
                        <td className="py-3 px-4 text-xs text-charcoal">
                          {String(r.completed_tasks ?? 0)} / {String(r.total_tasks ?? 0)}
                        </td>
                        <td className="py-3 px-4 w-36">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-cream overflow-hidden">
                              <div
                                className="h-full bg-saffron rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-xs font-semibold text-charcoal">{pct}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* 7: Monthly Activity Report */}
            {activeConfig.slug === 'monthly-activity' && (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/70 bg-cream/20 text-xs uppercase text-muted">
                    <th className="py-3 px-4">Month</th>
                    <th className="py-3 px-4">Projects Started</th>
                    <th className="py-3 px-4">Tasks Created</th>
                    <th className="py-3 px-4">Tasks Completed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {rows.map((r, idx) => (
                    <tr key={String(r.month ?? idx)} className="hover:bg-cream/20">
                      <td className="py-3 px-4 font-medium text-charcoal">
                        {String(r.month ?? '—')}
                      </td>
                      <td className="py-3 px-4 text-charcoal">
                        {String(r.projects_started ?? 0)}
                      </td>
                      <td className="py-3 px-4 text-charcoal">{String(r.tasks_created ?? 0)}</td>
                      <td className="py-3 px-4 font-semibold text-emerald-700">
                        {String(r.tasks_completed ?? 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Required Notes from Specification */}
      <div className="text-xs text-muted space-y-1">
        <p>* Archived projects are excluded from all reports.</p>
        {activeConfig.slug === 'monthly-activity' && (
          <p>
            - Note: &ldquo;Tasks completed&rdquo; in the Monthly Activity report reflects the month
            a completed task was last updated.
          </p>
        )}
      </div>
    </div>
  );
}