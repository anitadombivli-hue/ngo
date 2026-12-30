import { useEffect, useMemo, useState } from 'react';
import {
  FolderKanban,
  FolderCheck,
  ListChecks,
  CircleDot,
  BarChart3,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../auth';
import { usePortfolio, progressForProject } from '../usePortfolio';
import { InlineLoader, ErrorState, EmptyState } from '../components/Feedback';
import { Modal } from '../components/Modal';
import {
  projectStatusBadgeClass,
  taskStatusBadgeClass,
  taskStatusDisplay,
  formatDate,
  roleLabel,
} from '../lib/format';
import type { DelayedOverview, Project, Task } from '../types';
import { api } from '../api';
import type { View } from './AppShell';

interface Props {
  onView: (v: View) => void;
}

function isDelayed(t: Task): boolean {
  if (!t.deadline || t.task_status === 'Completed') return false;
  const due = new Date(t.deadline + (t.deadline.length === 10 ? 'T23:59:59' : ''));
  return !Number.isNaN(due.getTime()) && due.getTime() < Date.now();
}

export function DashboardScreen({ onView }: Props) {
  const { user } = useAuth();
  const { projects, tasks, loading, error, reload } = usePortfolio();
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [delayedOpen, setDelayedOpen] = useState(false);
  const [delayedData, setDelayedData] = useState<DelayedOverview | null>(null);
  const [delayedLoading, setDelayedLoading] = useState(false);
  const [delayedError, setDelayedError] = useState('');

  // The delayed overview and its "common reasons" chart come from the backend
  useEffect(() => {
    if (!delayedOpen) return;
    let active = true;
    setDelayedLoading(true);
    setDelayedError('');
    api.progress
      .delayed()
      .then((res) => active && setDelayedData(res))
      .catch((err) => active && setDelayedError(err instanceof Error ? err.message : 'Could not load delayed tasks'))
      .finally(() => active && setDelayedLoading(false));
    return () => {
      active = false;
    };
  }, [delayedOpen]);

  const stats = useMemo(() => {
    const active = projects.filter((p) => p.pro_status !== 'Completed').length;
    const done = tasks.filter((t) => t.task_status === 'Completed').length;
    const inProgress = tasks.filter((t) => t.task_status === 'In_Progress').length;
    const pending = tasks.filter((t) => t.task_status === 'Pending').length;
    const delayed = tasks.filter(isDelayed);
    return { active, done, inProgress, pending, delayed, totalTasks: tasks.length };
  }, [projects, tasks]);

  const completedProjects = useMemo(
    () => projects.filter((p) => p.pro_status === 'Completed'),
    [projects],
  );

  const activeProjects = useMemo(
    () => projects.filter((p) => p.pro_status !== 'Completed'),
    [projects],
  );

  const delayIssues = delayedData?.reasons ?? [];
  const delayedTasks: Task[] = delayedData?.tasks ?? [];

  if (loading) return <InlineLoader label="Loading your workspace…" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const cards = [
    {
      label: 'Active Projects',
      value: stats.active,
      sub: 'Under delivery',
      icon: FolderKanban,
      accent: 'text-saffron',
      bg: 'bg-cream',
      onClick: () => onView('projects'),
      valueColor: '#fb923c',
    },
    {
      label: 'Completed Projects',
      value: completedProjects.length,
      sub: 'Delivered',
      icon: FolderCheck,
      accent: 'text-emerald-600',
      bg: 'bg-emerald-50',
      onClick: () => onView('projects'),
      valueColor: '#34d399',
    },
    {
      label: 'Tasks Completed',
      value: `${stats.done}/${stats.totalTasks}`,
      sub: 'Milestones met',
      icon: ListChecks,
      accent: 'text-golden',
      bg: 'bg-cream',
      onClick: () => onView('tasks'),
      valueColor: '#fbbf24',
    },
    {
      label: 'In Progress',
      value: stats.inProgress,
      sub: 'Being worked on',
      icon: CircleDot,
      accent: 'text-[#001CE8]',
      bg: 'bg-blue-50',
      onClick: () => onView('tasks'),
      valueColor: '#60a5fa',

    },
    {
      label: 'Delayed Tasks',
      value: stats.delayed.length,
      sub: 'Click for overview',
      icon: AlertTriangle,
      accent: 'text-red-600',
      bg: 'bg-red-50',
      onClick: () => setDelayedOpen(true),
      valueColor: '#ef4444',
    },
  ];

  const completionPct =
    stats.totalTasks > 0 ? Math.round((stats.done / stats.totalTasks) * 100) : 0;

  const taskBars = [
    { label: 'Completed', count: stats.done, color: '#10B981' },
    { label: 'In Progress', count: stats.inProgress, color: '#001CE8' },
    { label: 'Pending', count: stats.pending, color: '#F9B233' },
  ];

  const selectedProjectTasks = selectedProject
    ? tasks.filter((t) => t.project_id === selectedProject.pro_id)
    : [];

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/70">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-semibold text-charcoal">
            {roleLabel(user!.role)} Overview
          </h1>
          <p className="text-sm text-muted mt-0.5">Live snapshot of your projects and tasks.</p>
        </div>
      </div>

      {/* KPI Cards */}
      {/* KPI Cards */}
<section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 sm:gap-6">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.label}
              type="button"
              onClick={c.onClick}
              className="card p-6 group text-left cursor-pointer w-full"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-heading font-medium text-muted">{c.label}</h3>
                <span
                  className={`w-10 h-10 rounded-xl ${c.bg} ${c.accent} flex items-center justify-center group-hover:scale-105 transition-transform`}
                >
                  <Icon size={20} />
                </span>
              </div>
              <div className="flex items-baseline gap-2">
               <span
  className="text-3xl sm:text-4xl font-bold font-body"
  style={{ color: c.valueColor }}
>
  {c.value}
</span>
                <span className="text-xs font-semibold text-saffron uppercase tracking-wider">{c.sub}</span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Task Completion Bar Graph */}
      <section className="card p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
          <div>
            <h2 className="text-xl font-heading font-semibold text-charcoal flex items-center gap-2">
              <BarChart3 size={20} className="text-[#001CE8]" />
              <span>Task Completion Breakdown</span>
            </h2>
            <p className="text-sm text-muted mt-0.5">
              Distribution of tasks across workflow stages.
            </p>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-sans font-bold text-[#001CE8] tabular-nums">
              {completionPct}%
            </span>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Overall Completion
            </span>
          </div>
        </div>

        {stats.totalTasks === 0 ? (
          <EmptyState
            title="No tasks yet"
            subtitle="Task completion bars will appear once tasks are assigned."
            icon={<ListChecks size={24} />}
          />
        ) : (
          <div className="space-y-4">
            {taskBars.map((bar) => {
              const pct = Math.round((bar.count / stats.totalTasks) * 100);
              return (
                <div key={bar.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-base">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: bar.color }}
                      />
                      <span className="font-medium text-charcoal">{bar.label}</span>
                    </div>
                    <span className="font-sans font-semibold text-charcoal tabular-nums">
  {pct}%{' '}
  <span className="text-sm text-muted font-normal">
    ({bar.count} of {stats.totalTasks})
  </span>
</span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-cream overflow-hidden border border-border/60">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: bar.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Project Pulse (Clickable -> Task Breakdown) */}
      <section className="card p-6 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl font-heading font-semibold text-charcoal">Project Pulse</h2>
            <p className="text-sm text-muted mt-0.5">
              Click any project to inspect its task breakdown.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onView('projects')}
            className="text-xs font-semibold text-saffron hover:underline cursor-pointer"
          >
            View all →
          </button>
        </div>

        {activeProjects.length === 0 ? (
          <EmptyState
            title="No active projects"
            subtitle="Active projects you manage will appear here."
            icon={<FolderKanban size={24} />}
          />
        ) : (
          <div className="space-y-5">
            {activeProjects.slice(0, 6).map((p) => {
              const pct = progressForProject(p.pro_id, tasks);
              return (
                <button
                  key={p.pro_id}
                  type="button"
                  onClick={() => setSelectedProject(p)}
                  className="w-full text-left bg-cream/60 hover:bg-cream rounded-xl border border-border/70 p-4 transition-colors cursor-pointer"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-semibold font-heading text-charcoal">{p.pro_title}</h3>
                      <span className={`badge ${projectStatusBadgeClass(p.pro_status)}`}>
                        {p.pro_status}
                      </span>
                    </div>
                    <span className="text-sm font-bold text-charcoal">{pct}%</span>
                  </div>
                  <div className="w-full bg-white h-2.5 rounded-full overflow-hidden border border-border">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: pct === 100 ? '#F47B20' : '#F9B233',
                      }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>Lead: <strong className="text-charcoal">{p.manager_name}</strong></span>
                      <span>•</span>
                      <span>
                        Funder:{' '}
                        <strong className="text-charcoal">
                          {p.pro_funder?.trim() ? p.pro_funder : 'NA'}
                        </strong>
                      </span>
                    </div>
                    <span>Due {formatDate(p.end_date)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed Projects Section */}
      <section className="card p-6 sm:p-8">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-xl font-heading font-semibold text-charcoal flex items-center gap-2">
              <CheckCircle2 size={20} className="text-emerald-600" />
              <span>Completed Projects</span>
            </h2>
            <p className="text-sm text-muted mt-0.5">
              Delivered initiatives — click any project for its task summary.
            </p>
          </div>
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
            {completedProjects.length} Completed
          </span>
        </div>

        {completedProjects.length === 0 ? (
          <EmptyState
            title="No completed projects yet"
            subtitle="Projects marked Completed will be listed here."
            icon={<CheckCircle2 size={24} />}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {completedProjects.map((p) => {
              const pct = progressForProject(p.pro_id, tasks);
              return (
                <button
                  key={p.pro_id}
                  type="button"
                  onClick={() => setSelectedProject(p)}
                  className="text-left rounded-xl border border-emerald-200/70 bg-emerald-50/40 hover:bg-emerald-50 p-4 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h3 className="text-sm font-semibold font-heading text-charcoal truncate">
                      {p.pro_title}
                    </h3>
                    <span className="text-xs font-bold text-emerald-700 shrink-0">{pct}%</span>
                  </div>
                  <p className="text-xs text-muted">
                    Lead: {p.manager_name} • Completed {formatDate(p.end_date)}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Project Task Breakdown Modal */}
      <Modal
        open={!!selectedProject}
        onClose={() => setSelectedProject(null)}
        title={selectedProject ? `${selectedProject.pro_title} — Task Breakdown` : ''}
        size="lg"
      >
        {selectedProject && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
              <span className={`badge ${projectStatusBadgeClass(selectedProject.pro_status)}`}>
                {selectedProject.pro_status}
              </span>
              <span>Lead: <strong className="text-charcoal">{selectedProject.manager_name}</strong></span>
              <span>•</span>
              <span>{selectedProjectTasks.length} Tasks</span>
            </div>

            {selectedProjectTasks.length === 0 ? (
              <p className="text-sm text-muted py-6 text-center">No tasks assigned to this project yet.</p>
            ) : (
              <div className="divide-y divide-border/60 rounded-xl border border-border overflow-hidden">
                {selectedProjectTasks.map((t) => (
                  <div key={t.task_id} className="p-3.5 flex items-center justify-between gap-3 bg-white">
                    <div>
                      <p className="text-sm font-medium text-charcoal">{t.task_title}</p>
                      <p className="text-xs text-muted">
                        Project Officer: {t.assigned_to_name ?? 'Unassigned'} • Due {formatDate(t.deadline)}
                      </p>
                    </div>
                    <span className={`badge ${taskStatusBadgeClass(t.task_status)}`}>
                      {taskStatusDisplay(t.task_status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Delayed Tasks Overview Modal (with Chart of Common Issues) */}
      <Modal
        open={delayedOpen}
        onClose={() => setDelayedOpen(false)}
        title="Delayed Tasks Overview"
        size="lg"
      >
        <div className="space-y-6">
          {delayedLoading ? (
            <InlineLoader label="Loading delayed tasks…" />
          ) : delayedError ? (
            <p className="text-sm text-red-700 py-8 text-center">{delayedError}</p>
          ) : delayedTasks.length === 0 ? (
            <p className="text-sm text-muted py-8 text-center">
              Great news — there are currently no delayed tasks.
            </p>
          ) : (
            <>
              {/* Common Issues Chart */}
              <div className="rounded-xl border border-border bg-cream/30 p-4 space-y-3">
                <h3 className="text-sm font-heading font-semibold text-charcoal">
                  Common Delay Issues
                </h3>
                <div className="space-y-2.5">
                  {delayIssues.map((item) => {
                    const pct = Math.round((item.count / delayedTasks.length) * 100);
                    return (
                      <div key={item.reason} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-charcoal">{item.reason}</span>
                          <span className="text-muted tabular-nums">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-white border border-border/60 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-red-500 transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Delayed Task List */}
              <div className="divide-y divide-border/60 rounded-xl border border-border overflow-hidden">
                {delayedTasks.map((t) => (
                  <div key={t.task_id} className="p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-charcoal">{t.task_title}</p>
                      <p className="text-xs text-muted">
                        {t.pro_title} • Project Officer: {t.assigned_to_name ?? 'Unassigned'} • Due{' '}
                        {formatDate(t.deadline)}
                      </p>
                      {(t.latest_reason || t.latest_remark) && (
                        <p className="text-[11px] text-red-700 mt-0.5">
                          <strong>Reason:</strong> {t.latest_reason ?? 'No reason given'}
                          {t.latest_remark ? ` — ${t.latest_remark}` : ''}
                        </p>
                      )}
                    </div>
                    <span className={`badge ${taskStatusBadgeClass(t.task_status)}`}>
                      {taskStatusDisplay(t.task_status)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}