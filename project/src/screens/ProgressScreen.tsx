import { useEffect, useState } from 'react';
import {
  TrendingUp,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ChevronRight,
  X,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../auth';

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ||
  'https://sevavardhini-backend.onrender.com/api';

interface ProjectProgressItem {
  pro_id: number;
  pro_title: string;
  pro_status: string;
  start_date: string;
  end_date: string;
  project_overdue: boolean;
  total_tasks: number;
  completed_tasks: number;
  in_progress_tasks: number;
  pending_tasks: number;
  delayed_tasks: number;
  completion_percentage: number;
}

interface ProgressTaskItem {
  task_id: number;
  task_title: string;
  task_status: string;
  task_priority: string;
  deadline: string | null;
  assigned_to_name: string | null;
  days_overdue: number;
}

interface ProjectProgressDetail extends ProjectProgressItem {
  completed_tasks_list: ProgressTaskItem[];
  pending_tasks_list: ProgressTaskItem[];
  delayed_tasks_list: ProgressTaskItem[];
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
        // ignore non-JSON entries
      }
    }
  }
  return null;
}

function formatDate(d: string | null | undefined): string {
  if (!d) return '—';
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return d;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function ProgressScreen() {
  const { user } = useAuth();
  const isCoordinator = user?.role === 'Coordinator';

  const [projects, setProjects] = useState<ProjectProgressItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ProjectProgressDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Fetch all projects progress: GET /progress
  useEffect(() => {
    let cancelled = false;
    async function loadProgress() {
      setLoading(true);
      setError(null);
      try {
        const token = getAuthToken();
        const res = await fetch(`${API_BASE}/progress`, {
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.message || json.error || `Failed to load progress (${res.status})`);
        }
        if (!cancelled) {
          setProjects(json.projects ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load progress');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadProgress();
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch single project task breakdown: GET /progress/:id
  const openProjectDetail = async (proId: number) => {
    setSelectedId(proId);
    setDetail(null);
    setDetailLoading(true);
    setDetailError(null);
    try {
      const token = getAuthToken();
      const res = await fetch(`${API_BASE}/progress/${proId}`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || json.error || `Failed to load project breakdown (${res.status})`);
      }
      const p = json.project ?? json;
      setDetail({
        ...p,
        completed_tasks_list: Array.isArray(p.completed_tasks) ? p.completed_tasks : [],
        pending_tasks_list: Array.isArray(p.pending_tasks) ? p.pending_tasks : [],
        delayed_tasks_list: Array.isArray(p.delayed_tasks) ? p.delayed_tasks : [],
      });
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Failed to load project breakdown');
    } finally {
      setDetailLoading(false);
    }
  };

  const totalProjects = projects.length;
  const avgCompletion =
    totalProjects > 0
      ? Math.round(
          projects.reduce((acc, p) => acc + Number(p.completion_percentage || 0), 0) /
            totalProjects,
        )
      : 0;
  const overdueProjectsCount = projects.filter((p) => p.project_overdue).length;
  const totalDelayedTasks = projects.reduce((acc, p) => acc + Number(p.delayed_tasks || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-heading font-semibold text-charcoal">
          Project Progress Tracking
        </h1>
        <p className="text-sm text-muted">
          Completion is automatically calculated from task statuses. Click any project to inspect
          completed, pending, and delayed tasks.
        </p>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-border/70 bg-white p-4">
          <span className="text-xs text-muted font-medium">Tracked Projects</span>
          <p className="text-2xl font-heading font-semibold text-charcoal mt-1">{totalProjects}</p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-white p-4">
          <span className="text-xs text-muted font-medium">Average Completion</span>
          <p className="text-2xl font-heading font-semibold text-saffron mt-1">{avgCompletion}%</p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-white p-4">
          <span className="text-xs text-muted font-medium">Overdue Projects</span>
          <p className="text-2xl font-heading font-semibold text-red-600 mt-1">
            {overdueProjectsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-white p-4">
          <span className="text-xs text-muted font-medium">Delayed Tasks</span>
          <p className="text-2xl font-heading font-semibold text-amber-600 mt-1">
            {totalDelayedTasks}
          </p>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Loading State */}
      {loading ? (
        <div className="py-14 text-center text-sm text-muted">Loading project progress...</div>
      ) : projects.length === 0 ? (
        <div className="rounded-2xl border border-border/70 bg-white py-12 text-center text-sm text-muted">
          No active projects to track.
        </div>
      ) : (
        /* Project Progress Cards */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {projects.map((p) => {
            const pct = Number(p.completion_percentage ?? 0);
            return (
              <div
                key={p.pro_id}
                onClick={() => openProjectDetail(p.pro_id)}
                className="rounded-2xl border border-border/70 bg-white p-5 hover:border-saffron/60 hover:shadow-sm transition-all cursor-pointer space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-heading font-semibold text-charcoal">
                        {p.pro_title}
                      </h2>
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                          p.pro_status === 'Completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : p.pro_status === 'Ongoing'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {p.pro_status}
                      </span>
                      {p.project_overdue && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700">
                          <AlertTriangle size={12} />
                          Project Overdue
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted mt-1">
                      {formatDate(p.start_date)} – {formatDate(p.end_date)}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs font-medium text-saffron shrink-0">
                    <span>Details</span>
                    <ChevronRight size={15} />
                  </span>
                </div>

                {/* Progress Bar */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-muted font-medium flex items-center gap-1">
                      <TrendingUp size={13} />
                      Overall Progress
                    </span>
                    <span className="font-semibold text-charcoal">{pct}%</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-cream overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        pct === 100 ? 'bg-emerald-500' : 'bg-saffron'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Task Count Pills */}
                <div className="grid grid-cols-4 gap-2 pt-1 text-center text-xs">
                  <div className="rounded-xl bg-cream/50 py-2 px-1">
                    <div className="font-semibold text-charcoal">{p.total_tasks}</div>
                    <div className="text-[11px] text-muted">Total</div>
                  </div>
                  <div className="rounded-xl bg-emerald-50 py-2 px-1">
                    <div className="font-semibold text-emerald-700">{p.completed_tasks}</div>
                    <div className="text-[11px] text-emerald-700/80">Done</div>
                  </div>
                  <div className="rounded-xl bg-amber-50 py-2 px-1">
                    <div className="font-semibold text-amber-700">
                      {Number(p.in_progress_tasks || 0) + Number(p.pending_tasks || 0)}
                    </div>
                    <div className="text-[11px] text-amber-700/80">Open</div>
                  </div>
                  <div className="rounded-xl bg-red-50 py-2 px-1">
                    <div className="font-semibold text-red-700">{p.delayed_tasks}</div>
                    <div className="text-[11px] text-red-700/80">Delayed</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Drill-down Modal: GET /progress/:id */}
      {selectedId !== null && (
        <div
          className="fixed inset-0 z-50 bg-charcoal/50 flex items-center justify-center p-4"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="w-full max-w-4xl rounded-2xl bg-white border border-border shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-border/70 bg-cream/40 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-heading font-semibold text-charcoal">
                    {detail?.pro_title || 'Project Task Breakdown'}
                  </h2>
                  {detail?.project_overdue && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                      Overdue
                    </span>
                  )}
                </div>
                {isCoordinator && (
                  <p className="text-xs text-muted mt-0.5">
                    Showing tasks assigned to you in this project.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="text-muted hover:text-charcoal cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {detailLoading ? (
                <div className="py-12 text-center text-sm text-muted">
                  Loading task breakdown...
                </div>
              ) : detailError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {detailError}
                </div>
              ) : detail ? (
                <>
                  {/* Modal Progress Header */}
                  <div className="rounded-xl bg-cream/40 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="text-xs text-muted">
                      Timeline:{' '}
                      <strong className="text-charcoal">
                        {formatDate(detail.start_date)} – {formatDate(detail.end_date)}
                      </strong>{' '}
                      • Status: <strong className="text-charcoal">{detail.pro_status}</strong>
                    </div>
                    <div className="text-sm font-semibold text-charcoal">
                      Completion: <span className="text-saffron">{detail.completion_percentage}%</span>
                    </div>
                  </div>

                  {/* Three Task Lists: Delayed, Pending (Pending + In_Progress), Completed */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Delayed Tasks */}
                    <div className="rounded-2xl border border-red-200/80 bg-red-50/30 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs uppercase tracking-wider font-semibold text-red-700 flex items-center gap-1.5">
                          <AlertTriangle size={14} />
                          Delayed ({detail.delayed_tasks_list.length})
                        </h3>
                      </div>
                      {detail.delayed_tasks_list.length === 0 ? (
                        <p className="text-xs text-muted py-4 text-center">No delayed tasks.</p>
                      ) : (
                        <div className="space-y-2">
                          {detail.delayed_tasks_list.map((t) => (
                            <div
                              key={t.task_id}
                              className="rounded-xl bg-white border border-red-200/70 p-3 text-xs space-y-1"
                            >
                              <div className="font-semibold text-charcoal">{t.task_title}</div>
                              <div className="text-muted">
                                {t.assigned_to_name || 'Unassigned'} • {t.task_priority}
                              </div>
                              <div className="text-red-600 font-semibold">
                                Due {formatDate(t.deadline)} ({t.days_overdue}d overdue)
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Pending & In_Progress Tasks */}
                    <div className="rounded-2xl border border-amber-200/80 bg-amber-50/30 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs uppercase tracking-wider font-semibold text-amber-800 flex items-center gap-1.5">
                          <Clock size={14} />
                          Pending &amp; Active ({detail.pending_tasks_list.length})
                        </h3>
                      </div>
                      {detail.pending_tasks_list.length === 0 ? (
                        <p className="text-xs text-muted py-4 text-center">No pending tasks.</p>
                      ) : (
                        <div className="space-y-2">
                          {detail.pending_tasks_list.map((t) => (
                            <div
                              key={t.task_id}
                              className="rounded-xl bg-white border border-border/70 p-3 text-xs space-y-1"
                            >
                              <div className="font-semibold text-charcoal">{t.task_title}</div>
                              <div className="text-muted">
                                {t.assigned_to_name || 'Unassigned'} •{' '}
                                {t.task_status.replace('_', ' ')}
                              </div>
                              <div className="text-muted">
                                Priority: {t.task_priority} • Due {formatDate(t.deadline)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Completed Tasks */}
                    <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs uppercase tracking-wider font-semibold text-emerald-800 flex items-center gap-1.5">
                          <CheckCircle2 size={14} />
                          Completed ({detail.completed_tasks_list.length})
                        </h3>
                      </div>
                      {detail.completed_tasks_list.length === 0 ? (
                        <p className="text-xs text-muted py-4 text-center">No completed tasks.</p>
                      ) : (
                        <div className="space-y-2">
                          {detail.completed_tasks_list.map((t) => (
                            <div
                              key={t.task_id}
                              className="rounded-xl bg-white border border-border/70 p-3 text-xs space-y-1"
                            >
                              <div className="font-semibold text-charcoal">{t.task_title}</div>
                              <div className="text-muted">
                                {t.assigned_to_name || 'Unassigned'} • {t.task_priority}
                              </div>
                              <div className="text-emerald-700">Due {formatDate(t.deadline)}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}