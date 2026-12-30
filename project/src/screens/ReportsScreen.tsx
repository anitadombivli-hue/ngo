import { useEffect, useMemo, useRef, useState } from 'react';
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
  Download,
  ChevronDown,
  Image as ImageIcon,
  FileCode2,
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
  | 'partners'
  | 'delay-reasons'
  | 'monthly-activity';

interface ReportConfig {
  slug: ReportSlug;
  label: string;
  adminOnly: boolean;
  icon: typeof BarChart3;
  filters: ('project_id' | 'status' | 'priority' | 'date_range' | 'location' | 'partner')[];
  dateLabel?: string;
}

const REPORTS: ReportConfig[] = [
  {
    slug: 'project-summary',
    label: 'Project Summary Report',
    adminOnly: false,
    icon: BarChart3,
    filters: ['status', 'location', 'partner'],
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
    filters: ['location', 'partner'],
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
    adminOnly: false,
    icon: Layers,
    filters: ['status', 'date_range'],
    dateLabel: 'Project Start Date',
  },
  {
    slug: 'funders',
    label: 'Funder Report',
    adminOnly: false,
    icon: Building2,
    filters: ['status', 'date_range'],
    dateLabel: 'Project Start Date',
  },
  {
    slug: 'partners',
    label: 'Partnering Organisation Report',
    adminOnly: false,
    icon: Building2,
    filters: ['status', 'date_range'],
    dateLabel: 'Project Start Date',
  },
  {
    slug: 'delay-reasons',
    label: 'Delay Reasons Report',
    adminOnly: false,
    icon: AlertCircle,
    filters: ['project_id'],
  },
  {
    slug: 'monthly-activity',
    label: 'Monthly Activity Report',
    adminOnly: false,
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

function formatPartners(val: unknown): string {
  if (Array.isArray(val)) return val.join(', ') || '—';
  if (typeof val === 'string' && val.trim()) return val;
  return '—';
}

interface VerticalBarGroup {
  label: string;
  primaryValue: number;
  secondaryValue: number;
  tertiaryValue?: number;
}

function buildGraphGroups(
  slug: ReportSlug,
  rows: Record<string, unknown>[],
): {
  primaryLabel: string;
  secondaryLabel: string;
  tertiaryLabel: string;
  groups: VerticalBarGroup[];
} {
  let primaryLabel = 'Total';
  let secondaryLabel = 'Completed';
  let tertiaryLabel = '';
  let groups: VerticalBarGroup[] = [];

  if (slug === 'project-summary' || slug === 'completed-projects') {
    primaryLabel = 'Total Tasks';
    secondaryLabel = 'Completed';
    groups = rows.map((r) => ({
      label: String(r.pro_title ?? '—'),
      primaryValue: Number(r.total_tasks ?? 0),
      secondaryValue: Number(r.completed_tasks ?? 0),
    }));
  } else if (slug === 'task-status') {
    primaryLabel = 'Total Tasks';
    secondaryLabel = 'In Status';
    const total = rows.length;
    groups = [
      {
        label: 'Completed',
        primaryValue: total,
        secondaryValue: rows.filter((r) => String(r.task_status) === 'Completed').length,
      },
      {
        label: 'In Progress',
        primaryValue: total,
        secondaryValue: rows.filter((r) => String(r.task_status) === 'In_Progress').length,
      },
      {
        label: 'Pending',
        primaryValue: total,
        secondaryValue: rows.filter((r) => String(r.task_status) === 'Pending').length,
      },
    ];
  } else if (slug === 'priority') {
    primaryLabel = 'Total Tasks';
    secondaryLabel = 'Completed';
    groups = ['High', 'Medium', 'Low'].map((prio) => {
      const matching = rows.filter((r) => String(r.task_priority) === prio);
      return {
        label: `${prio} Priority`,
        primaryValue: matching.length,
        secondaryValue: matching.filter((r) => String(r.task_status) === 'Completed').length,
      };
    });
  } else if (slug === 'by-domain' || slug === 'funders') {
    primaryLabel = 'Total Tasks';
    secondaryLabel = 'Completed';
    groups = rows.map((r) => ({
      label: String(r.group_name || 'Not specified'),
      primaryValue: Number(r.total_tasks ?? 0),
      secondaryValue: Number(r.completed_tasks ?? 0),
    }));
  } else {
    primaryLabel = 'Tasks Created';
    secondaryLabel = 'Tasks Completed';
    tertiaryLabel = 'Projects Started';
    groups = rows.map((r) => ({
      label: String(r.month ?? '—'),
      primaryValue: Number(r.tasks_created ?? 0),
      secondaryValue: Number(r.tasks_completed ?? 0),
      tertiaryValue: Number(r.projects_started ?? 0),
    }));
  }

  return { primaryLabel, secondaryLabel, tertiaryLabel, groups };
}

function ReportGraphPanel({
  slug,
  label,
  rows,
  generatedAt,
}: {
  slug: ReportSlug;
  label: string;
  rows: Record<string, unknown>[];
  generatedAt?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-border/70 bg-white p-6 text-center text-sm text-muted">
        No records available to generate a graph for {label}.
      </div>
    );
  }

  const { primaryLabel, secondaryLabel, tertiaryLabel, groups } = buildGraphGroups(slug, rows);

  const rawMax = Math.max(
    4,
    ...groups.flatMap((g) => [g.primaryValue, g.secondaryValue, g.tertiaryValue ?? 0]),
  );
  const step = Math.max(1, Math.ceil(rawMax / 4));
  const niceMax = step * 4;
  const yTicks = [niceMax, step * 3, step * 2, step, 0];

  return (
    <div className="rounded-2xl border border-border/70 bg-white p-5 sm:p-7 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-heading font-semibold text-charcoal flex items-center gap-2">
            <BarChart2 size={19} className="text-[#001CE8]" />
            <span>{label}</span>
          </h3>
          <p className="text-xs text-muted mt-0.5">
            {groups.length} {groups.length === 1 ? 'entry' : 'entries'}
            {generatedAt ? ` • Generated ${formatDate(generatedAt)}` : ''}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="min-w-[540px]">
          <div className="flex items-stretch gap-3 h-64">
            <div className="flex flex-col justify-between text-right pr-2 py-0.5 text-xs font-sans text-muted tabular-nums select-none shrink-0 w-10">
              {yTicks.map((tick) => (
                <span key={tick}>{tick}</span>
              ))}
            </div>

            <div className="relative flex-1 flex items-end justify-around gap-4 border-b border-border/80 px-2">
              <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                {yTicks.map((tick) => (
                  <div
                    key={tick}
                    className={`w-full border-t ${
                      tick === 0 ? 'border-transparent' : 'border-border/40 border-dashed'
                    }`}
                  />
                ))}
              </div>

              {groups.map((g, idx) => {
                const h1 = Math.round((g.primaryValue / niceMax) * 100);
                const h2 = Math.round((g.secondaryValue / niceMax) * 100);
                const h3 =
                  g.tertiaryValue !== undefined
                    ? Math.round((g.tertiaryValue / niceMax) * 100)
                    : null;

                return (
                  <div
                    key={`${g.label}-${idx}`}
                    className="relative z-10 flex-1 max-w-[110px] h-full flex items-end justify-center gap-1.5 group"
                  >
                    <div
                      title={`${g.label} — ${primaryLabel}: ${g.primaryValue}`}
                      className="w-7 sm:w-9 rounded-t-md bg-slate-200/90 hover:bg-slate-300 transition-all duration-500 flex items-start justify-center"
                      style={{ height: `${Math.max(h1, g.primaryValue > 0 ? 4 : 0)}%` }}
                    >
                      {g.primaryValue > 0 && (
                        <span className="text-[10px] font-sans font-semibold text-charcoal/80 -mt-4 tabular-nums">
                          {g.primaryValue}
                        </span>
                      )}
                    </div>

                    <div
                      title={`${g.label} — ${secondaryLabel}: ${g.secondaryValue}`}
                      className="w-7 sm:w-9 rounded-t-md bg-[#001CE8] hover:opacity-90 transition-all duration-500 flex items-start justify-center"
                      style={{ height: `${Math.max(h2, g.secondaryValue > 0 ? 4 : 0)}%` }}
                    >
                      {g.secondaryValue > 0 && (
                        <span className="text-[10px] font-sans font-semibold text-[#001CE8] -mt-4 tabular-nums">
                          {g.secondaryValue}
                        </span>
                      )}
                    </div>

                    {h3 !== null && (
                      <div
                        title={`${g.label} — ${tertiaryLabel}: ${g.tertiaryValue}`}
                        className="w-6 sm:w-7 rounded-t-md bg-saffron hover:opacity-90 transition-all duration-500 flex items-start justify-center"
                        style={{ height: `${Math.max(h3, (g.tertiaryValue ?? 0) > 0 ? 4 : 0)}%` }}
                      >
                        {(g.tertiaryValue ?? 0) > 0 && (
                          <span className="text-[10px] font-sans font-semibold text-saffron -mt-4 tabular-nums">
                            {g.tertiaryValue}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-start gap-3 mt-2.5">
            <div className="w-10 shrink-0" />
            <div className="flex-1 flex justify-around gap-4 px-2">
              {groups.map((g, idx) => (
                <div
                  key={`${g.label}-axis-${idx}`}
                  title={g.label}
                  className="flex-1 max-w-[110px] text-center text-xs font-medium text-muted truncate"
                >
                  {g.label}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-6 pt-1 text-xs font-medium text-charcoal">
        <span className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-slate-200 border border-slate-300" />
          <span className="text-muted">{primaryLabel}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-[#001CE8]" />
          <span className="text-[#001CE8] font-semibold">{secondaryLabel}</span>
        </span>
        {tertiaryLabel && (
          <span className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-saffron" />
            <span className="text-saffron font-semibold">{tertiaryLabel}</span>
          </span>
        )}
      </div>
    </div>
  );
}
function loadLogoImage(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = '/Sevavardhini_Logo.svg';
  });
}
export function ReportsScreen() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const isPM = user?.role === 'Project_Manager';

  // Both Admin and Project Manager now see every report menu
  const visibleReports = REPORTS.filter((r) => !r.adminOnly || isAdmin || isPM);
  const [activeSlug, setActiveSlug] = useState<ReportSlug>('project-summary');
  const [showGraph, setShowGraph] = useState(false);
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const saveMenuRef = useRef<HTMLDivElement | null>(null);

  // Filter states
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [debouncedLocation, setDebouncedLocation] = useState('');
  const [debouncedPartner, setDebouncedPartner] = useState('');
  const [partnerFilter, setPartnerFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Report payload
  const [data, setData] = useState<ReportApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeConfig =
    visibleReports.find((r) => r.slug === activeSlug) ?? visibleReports[0];

  // Close Save dropdown when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (saveMenuRef.current && !saveMenuRef.current.contains(e.target as Node)) {
        setSaveMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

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
    setLocationFilter('');
    setPartnerFilter('');
    setFromDate('');
    setToDate('');
    setError(null);
  };

  // Build query string for active report
  // Location and partner filters are sent to the server (so CSV matches), after a short pause in typing
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedLocation(locationFilter.trim());
      setDebouncedPartner(partnerFilter.trim());
    }, 400);
    return () => clearTimeout(t);
  }, [locationFilter, partnerFilter]);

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
    if (activeConfig.filters.includes('location') && debouncedLocation) {
      params.set('location', debouncedLocation);
    }
    if (activeConfig.filters.includes('partner') && debouncedPartner) {
      params.set('partner', debouncedPartner);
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
  }, [activeConfig.slug, projectId, status, priority, fromDate, toDate, debouncedLocation, debouncedPartner]);

  // Apply client-side District & Partner filters for instant responsiveness
  const rows = useMemo(() => {
    const rawRows = data?.rows ?? [];
    return rawRows.filter((r) => {
      if (status && activeConfig.filters.includes('status')) {
        if (activeConfig.slug === 'task-status' || activeConfig.slug === 'priority') {
          if (String(r.task_status ?? '') !== status) return false;
        } else if (activeConfig.slug === 'project-summary' || activeConfig.slug === 'completed-projects') {
          if (String(r.pro_status ?? '') !== status) return false;
        }
      }
      return true;
    });
  }, [data?.rows, status, activeConfig.slug, activeConfig.filters, locationFilter, partnerFilter]);

  // 1. Save as CSV via backend ?format=csv
  const handleExportCsv = async () => {
    setSaveMenuOpen(false);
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

  // 2. Save as PDF via browser print dialog
  const handleExportPdf = () => {
    setSaveMenuOpen(false);
    window.print();
  };

  // 3. Save as JSON
  const handleExportJson = () => {
    setSaveMenuOpen(false);
    const payload = {
      organization: 'Sevavardhini',
      report: activeConfig.label,
      generated_at: data?.generated_at ?? new Date().toISOString(),
      summary: data?.summary ?? {},
      count: rows.length,
      rows,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${activeConfig.slug}-report.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // 4. Shared high-res canvas export for both JPG and PNG
  const handleExportImage = async (format: 'jpeg' | 'png') => {
    setSaveMenuOpen(false);
    const logoImg = await loadLogoImage();

    const scale = 2;
    const width = 1180;
    const pad = 44;

    const kpiHeight = summaryCards.length > 0 ? 96 : 0;
    const graphHeight = showGraph && rows.length > 0 ? 310 : 0;
    const rowHeight = 36;
    const tableHeaderHeight = 40;
    const maxRows = Math.min(rows.length, 30);
    const tableHeight = tableHeaderHeight + Math.max(1, maxRows) * rowHeight + 24;
    const totalHeight = Math.max(460, 140 + kpiHeight + graphHeight + tableHeight + 50);

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = totalHeight * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(scale, scale);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, totalHeight);

    ctx.fillStyle = '#001CE8';
    ctx.fillRect(0, 0, width, 8);

    // Draw Sevavardhini logo on the left-hand side of the header
    let textX = pad;
    if (logoImg) {
      const targetH = 48;
      const ratio =
        logoImg.naturalWidth && logoImg.naturalHeight
          ? logoImg.naturalWidth / logoImg.naturalHeight
          : 1;
      const targetW = Math.min(120, targetH * ratio);
      ctx.drawImage(logoImg, pad, 28, targetW, targetH);
      textX = pad + targetW + 16;
    }

    ctx.fillStyle = '#1F2937';
    ctx.font = 'bold 22px Inter, system-ui, sans-serif';
    ctx.fillText(`Sevavardhini — ${activeConfig.label}`, textX, 52);

    ctx.fillStyle = '#6B7280';
    ctx.font = '13px Inter, system-ui, sans-serif';
    const generatedLabel = data?.generated_at
      ? new Date(data.generated_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
      : new Date().toLocaleDateString('en-IN', { dateStyle: 'medium' });
    ctx.fillText(`Generated: ${generatedLabel}  •  Total Records: ${rows.length}`, textX, 76);

    ctx.strokeStyle = '#E5E7EB';
    ctx.beginPath();
    ctx.moveTo(pad, 94);
    ctx.lineTo(width - pad, 94);
    ctx.stroke();

    let cursorY = 116;

    if (summaryCards.length > 0) {
      const visibleCards = summaryCards.slice(0, 5);
      const gap = 14;
      const cardW = (width - pad * 2 - gap * (visibleCards.length - 1)) / visibleCards.length;
      visibleCards.forEach((card, idx) => {
        const x = pad + idx * (cardW + gap);
        ctx.fillStyle = '#FAF8F5';
        ctx.strokeStyle = '#E5E7EB';
        ctx.beginPath();
        ctx.roundRect(x, cursorY, cardW, 74, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#6B7280';
        ctx.font = '11px Inter, system-ui, sans-serif';
        ctx.fillText(card.label.slice(0, 22), x + 14, cursorY + 24);

        ctx.fillStyle = '#1F2937';
        ctx.font = 'bold 22px Inter, system-ui, sans-serif';
        ctx.fillText(String(card.value), x + 14, cursorY + 54);
      });
      cursorY += kpiHeight;
    }

    if (showGraph && rows.length > 0) {
      const { primaryLabel, secondaryLabel, groups } = buildGraphGroups(activeConfig.slug, rows);
      const visibleGroups = groups.slice(0, 8);
      const rawMax = Math.max(4, ...visibleGroups.flatMap((g) => [g.primaryValue, g.secondaryValue]));
      const step = Math.max(1, Math.ceil(rawMax / 4));
      const niceMax = step * 4;

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E5E7EB';
      ctx.beginPath();
      ctx.roundRect(pad, cursorY, width - pad * 2, 286, 14);
      ctx.fill();
      ctx.stroke();

      const plotLeft = pad + 56;
      const plotRight = width - pad - 28;
      const plotTop = cursorY + 34;
      const plotBottom = cursorY + 224;
      const plotH = plotBottom - plotTop;
      const plotW = plotRight - plotLeft;

      ctx.font = '11px Inter, system-ui, sans-serif';
      for (let i = 0; i <= 4; i++) {
        const val = step * i;
        const y = plotBottom - (val / niceMax) * plotH;
        ctx.fillStyle = '#6B7280';
        ctx.textAlign = 'right';
        ctx.fillText(String(val), plotLeft - 10, y + 4);

        ctx.strokeStyle = i === 0 ? '#D1D5DB' : '#F3F4F6';
        ctx.beginPath();
        ctx.moveTo(plotLeft, y);
        ctx.lineTo(plotRight, y);
        ctx.stroke();
      }
      ctx.textAlign = 'left';

      const slotW = plotW / Math.max(1, visibleGroups.length);
      const barW = Math.min(28, slotW * 0.28);

      visibleGroups.forEach((g, idx) => {
        const centerX = plotLeft + slotW * idx + slotW / 2;
        const h1 = (g.primaryValue / niceMax) * plotH;
        const h2 = (g.secondaryValue / niceMax) * plotH;

        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(centerX - barW - 3, plotBottom - h1, barW, h1);

        ctx.fillStyle = '#001CE8';
        ctx.fillRect(centerX + 3, plotBottom - h2, barW, h2);

        ctx.fillStyle = '#4B5563';
        ctx.font = '11px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        const shortLabel = g.label.length > 14 ? `${g.label.slice(0, 13)}…` : g.label;
        ctx.fillText(shortLabel, centerX, plotBottom + 18);
      });
      ctx.textAlign = 'left';

      const legendY = cursorY + 266;
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.arc(width / 2 - 110, legendY - 4, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6B7280';
      ctx.font = '12px Inter, system-ui, sans-serif';
      ctx.fillText(primaryLabel, width / 2 - 98, legendY);

      ctx.fillStyle = '#001CE8';
      ctx.beginPath();
      ctx.arc(width / 2 + 16, legendY - 4, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#001CE8';
      ctx.font = 'bold 12px Inter, system-ui, sans-serif';
      ctx.fillText(secondaryLabel, width / 2 + 28, legendY);

      cursorY += graphHeight;
    }

    let headers: string[] = [];
    let tableRows: string[][] = [];

    if (activeConfig.slug === 'project-summary' || activeConfig.slug === 'completed-projects') {
      headers = ['Project', 'Domain', 'Location', 'Partners', 'Manager', 'Status', 'Completion'];
      tableRows = rows.slice(0, maxRows).map((r) => [
        String(r.pro_title ?? '—'),
        String(r.pro_domain ?? '—'),
        String(r.pro_location ?? '—'),
        formatPartners(r.partners),
        String(r.manager_name ?? '—'),
        String(r.pro_status ?? '—'),
        `${Number(r.completion_percentage ?? 0)}%`,
      ]);
    } else if (activeConfig.slug === 'task-status' || activeConfig.slug === 'priority') {
      headers = ['Task Title', 'Project', 'Project Officer', 'Priority', 'Status', 'Deadline', 'Delay Reason'];
      tableRows = rows.slice(0, maxRows).map((r) => [
        String(r.task_title ?? '—'),
        String(r.pro_title ?? '—'),
        String(r.assigned_to_name || 'Unassigned'),
        String(r.task_priority ?? '—'),
        String(r.task_status ?? '—').replace('_', ' '),
        formatDate(r.deadline),
        String(r.delay_reason ?? '—'),
      ]);
    } else if (activeConfig.slug === 'delay-reasons') {
      headers = ['Reason for Delay', 'Delayed Tasks', 'Projects', 'Tasks'];
      tableRows = rows.slice(0, maxRows).map((r) => [
        String(r.reason ?? '—'),
        String(r.delayed_tasks ?? 0),
        String(r.projects ?? '—'),
        String(r.tasks ?? '—'),
      ]);
    } else if (
      activeConfig.slug === 'by-domain' ||
      activeConfig.slug === 'funders' ||
      activeConfig.slug === 'partners'
    ) {
      headers = [
        activeConfig.slug === 'by-domain'
          ? 'Domain'
          : activeConfig.slug === 'partners'
            ? 'Partnering Organisation'
            : 'Funder / CSR',
        'Projects',
        'Planning',
        'Ongoing',
        'Completed',
        'Completion',
      ];
      tableRows = rows.slice(0, maxRows).map((r) => [
        String(r.group_name || 'Not specified'),
        String(r.total_projects ?? 0),
        String(r.planning ?? 0),
        String(r.ongoing ?? 0),
        String(r.completed ?? 0),
        `${Number(r.completion_percentage ?? 0)}%`,
      ]);
    } else {
      headers = ['Month', 'Projects Started', 'Tasks Created', 'Tasks Completed'];
      tableRows = rows.slice(0, maxRows).map((r) => [
        String(r.month ?? '—'),
        String(r.projects_started ?? 0),
        String(r.tasks_created ?? 0),
        String(r.tasks_completed ?? 0),
      ]);
    }

    const tableW = width - pad * 2;
    const colW = tableW / headers.length;

    ctx.fillStyle = '#FAF5EE';
    ctx.fillRect(pad, cursorY, tableW, tableHeaderHeight);
    ctx.fillStyle = '#6B7280';
    ctx.font = 'bold 11px Inter, system-ui, sans-serif';
    headers.forEach((h, i) => {
      ctx.fillText(h.toUpperCase(), pad + i * colW + 10, cursorY + 25);
    });
    cursorY += tableHeaderHeight;

    if (tableRows.length === 0) {
      ctx.fillStyle = '#6B7280';
      ctx.font = '13px Inter, system-ui, sans-serif';
      ctx.fillText('No records found for this report.', pad + 12, cursorY + 24);
    } else {
      tableRows.forEach((cells, rIdx) => {
        if (rIdx % 2 === 1) {
          ctx.fillStyle = '#FAFAFA';
          ctx.fillRect(pad, cursorY, tableW, rowHeight);
        }
        ctx.strokeStyle = '#F3F4F6';
        ctx.beginPath();
        ctx.moveTo(pad, cursorY + rowHeight);
        ctx.lineTo(width - pad, cursorY + rowHeight);
        ctx.stroke();

        ctx.fillStyle = '#1F2937';
        ctx.font = '12px Inter, system-ui, sans-serif';
        cells.forEach((val, cIdx) => {
          const clipped = val.length > 18 ? `${val.slice(0, 17)}…` : val;
          ctx.fillText(clipped, pad + cIdx * colW + 10, cursorY + 23);
        });
        cursorY += rowHeight;
      });
    }

    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const ext = format === 'png' ? 'png' : 'jpg';
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${activeConfig.slug}-report.${ext}`;
        a.click();
        URL.revokeObjectURL(a.href);
      },
      mime,
      format === 'jpeg' ? 0.95 : undefined,
    );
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

  const hasActiveFilters = Boolean(
    projectId || status || priority || locationFilter || partnerFilter || fromDate || toDate,
  );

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
          <div>Total Records: {rows.length}</div>
        </div>
      </div>

      {/* Screen Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-heading font-semibold text-charcoal">Reports</h1>
          <p className="text-sm text-muted">
            Organization-wide project, task, priority, domain, funder, and monthly activity reports.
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

          {/* Multi-Format Save Dropdown */}
          <div className="relative" ref={saveMenuRef}>
            <button
              type="button"
              disabled={loading || exporting || Boolean(error)}
              onClick={() => setSaveMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-saffron hover:opacity-95 disabled:opacity-50 text-white text-sm font-medium shadow-sm transition-opacity cursor-pointer"
            >
              <Download size={16} />
              <span>{exporting ? 'Saving...' : 'Export or Print '}</span>
              <ChevronDown
                size={15}
                className={`transition-transform duration-200 ${saveMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {saveMenuOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-border bg-white shadow-xl py-1.5 z-30">
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="w-full px-4 py-2.5 text-left text-sm text-charcoal hover:bg-cream/60 flex items-center gap-2.5 cursor-pointer"
                >
                  <Printer size={16} className="text-saffron shrink-0" />
                  <div>
                    <div className="font-medium leading-tight">Save as PDF</div>
                    <div className="text-[11px] text-muted">Print-ready letterhead layout</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleExportImage('jpeg')}
                  className="w-full px-4 py-2.5 text-left text-sm text-charcoal hover:bg-cream/60 flex items-center gap-2.5 cursor-pointer"
                >
                  <ImageIcon size={16} className="text-[#001CE8] shrink-0" />
                  <div>
                    <div className="font-medium leading-tight">Download as JPG</div>
                    <div className="text-[11px] text-muted">Compact image snapshot</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleExportImage('png')}
                  className="w-full px-4 py-2.5 text-left text-sm text-charcoal hover:bg-cream/60 flex items-center gap-2.5 cursor-pointer"
                >
                  <ImageIcon size={16} className="text-indigo-600 shrink-0" />
                  <div>
                    <div className="font-medium leading-tight">Download as PNG</div>
                    <div className="text-[11px] text-muted">Lossless sharp image</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="w-full px-4 py-2.5 text-left text-sm text-charcoal hover:bg-cream/60 flex items-center gap-2.5 cursor-pointer"
                >
                  <FileSpreadsheet size={16} className="text-emerald-600 shrink-0" />
                  <div>
                    <div className="font-medium leading-tight">Save as CSV</div>
                    <div className="text-[11px] text-muted">Excel / spreadsheet format</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportJson}
                  className="w-full px-4 py-2.5 text-left text-sm text-charcoal hover:bg-cream/60 flex items-center gap-2.5 cursor-pointer"
                >
                  <FileCode2 size={16} className="text-muted shrink-0" />
                  <div>
                    <div className="font-medium leading-tight">Save as JSON</div>
                    <div className="text-[11px] text-muted">Structured raw data</div>
                  </div>
                </button>
              </div>
            )}
          </div>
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

      {/* Filter Bar */}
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

          {activeConfig.filters.includes('location') && (
            <div>
              <label className="block text-[11px] font-semibold uppercase text-muted mb-1">
                Location
              </label>
              <input
                type="text"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                placeholder="Filter location…"
                className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-charcoal w-36"
              />
            </div>
          )}

          {activeConfig.filters.includes('partner') && (
            <div>
              <label className="block text-[11px] font-semibold uppercase text-muted mb-1">
                Partner Org
              </label>
              <input
                type="text"
                value={partnerFilter}
                onChange={(e) => setPartnerFilter(e.target.value)}
                placeholder="Filter partner…"
                className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-charcoal w-40"
              />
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

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setProjectId('');
                setStatus('');
                setPriority('');
                setLocationFilter('');
                setPartnerFilter('');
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

      {/* Summary Cards */}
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

      {/* Generated Graph Panel */}
      {showGraph && !loading && !error && (
        <ReportGraphPanel
          slug={activeConfig.slug}
          label={activeConfig.label}
          rows={rows}
          generatedAt={data?.generated_at}
        />
      )}

      {/* Report Data Table */}
      <div className="rounded-2xl border border-border/70 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border/70 bg-cream/40 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-heading font-semibold text-charcoal">
            {activeConfig.label}
          </h2>
          <div className="text-xs text-muted">
            {loading ? 'Loading...' : `${rows.length} records`}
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
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4">Partners</th>
                    <th className="py-3 px-4">Manager &amp; Project Officers</th>
                    <th className="py-3 px-4">Timeline</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Tasks</th>
                    <th className="py-3 px-4">Completion</th>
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
                            {r.pro_funder ? `CSR: ${String(r.pro_funder)}` : 'CSR: NA'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-charcoal">
                          {String(r.pro_location ?? '—')}
                        </td>
                        <td className="py-3 px-4 text-xs text-muted">
                          {formatPartners(r.partners)}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-medium text-charcoal">
                            {String(r.manager_name ?? '—')}
                          </div>
                          <div className="text-muted">
                            {Array.isArray(r.coordinators)
                              ? r.coordinators.join(', ') || 'No project officers'
                              : String(r.coordinators || 'No project officers')}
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
                    <th className="py-3 px-4">Assigned Project Officer</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Deadline</th>
                    <th className="py-3 px-4">Overdue</th>
                    <th className="py-3 px-4">Delay Reason</th>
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
                        <td className="py-3 px-4 text-xs text-muted">
                          {r.delay_reason ? String(r.delay_reason) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* 5 & 6: Projects by Domain & Funder Reports */}
            {(activeConfig.slug === 'by-domain' ||
              activeConfig.slug === 'funders' ||
              activeConfig.slug === 'partners') && (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/70 bg-cream/20 text-xs uppercase text-muted">
                    <th className="py-3 px-4">
                      {activeConfig.slug === 'by-domain'
                        ? 'Domain'
                        : activeConfig.slug === 'partners'
                          ? 'Partnering Organisation'
                          : 'Funder / CSR'}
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

            {/* Delay Reasons Report */}
            {activeConfig.slug === 'delay-reasons' && (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/70 bg-cream/20 text-xs uppercase text-muted">
                    <th className="py-3 px-4">Reason for Delay</th>
                    <th className="py-3 px-4">Delayed Tasks</th>
                    <th className="py-3 px-4">Projects</th>
                    <th className="py-3 px-4">Tasks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {rows.map((r, idx) => (
                    <tr key={String(r.reason ?? idx)} className="hover:bg-cream/20">
                      <td className="py-3 px-4 font-medium text-charcoal">{String(r.reason ?? '—')}</td>
                      <td className="py-3 px-4 font-semibold text-red-700">{String(r.delayed_tasks ?? 0)}</td>
                      <td className="py-3 px-4 text-xs text-muted">{String(r.projects ?? '—')}</td>
                      <td className="py-3 px-4 text-xs text-muted">{String(r.tasks ?? '—')}</td>
                    </tr>
                  ))}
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