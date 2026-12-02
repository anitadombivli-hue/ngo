import { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Printer,
  FolderCheck,
  ClipboardList,
  BarChart3,
  AlertCircle,
} from 'lucide-react';
import { api } from '../api';
import { OrgLogo } from '../components/OrgLogo';
import type { Project, Task } from '../types';

type ReportTab = 'summary' | 'tasks' | 'completed';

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

function durationDays(start: string, end: string): string {
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return '—';
  const days = Math.max(1, Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
  return `${days} days`;
}

function isTaskDelayed(task: Task): boolean {
  if (task.task_status === 'Completed' || !task.deadline) return false;
  const due = new Date(task.deadline);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  return due < today;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsScreen() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ReportTab>('summary');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [taskStatusFilter, setTaskStatusFilter] = useState<string>('all');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [projRes, taskRes] = await Promise.all([
          api.projects.list(),
          api.tasks.list(),
        ]);
        if (!cancelled) {
          setProjects(projRes.projects ?? []);
          setTasks(taskRes.tasks ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load report data');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const projectRows = useMemo(() => {
    return projects.map((p) => {
      const pTasks = tasks.filter((t) => t.project_id === p.pro_id);
      const completed = pTasks.filter((t) => t.task_status === 'Completed').length;
      const delayed = pTasks.filter(isTaskDelayed).length;
      const pct = pTasks.length > 0 ? Math.round((completed / pTasks.length) * 100) : 0;
      return {
        ...p,
        totalTasks: pTasks.length,
        completedTasks: completed,
        pendingTasks: pTasks.length - completed,
        delayedTasks: delayed,
        completionPct: pct,
      };
    });
  }, [projects, tasks]);

  const completedProjects = useMemo(
    () => projectRows.filter((p) => p.pro_status === 'Completed'),
    [projectRows],
  );

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (projectFilter !== 'all' && String(t.project_id) !== projectFilter) return false;
      if (taskStatusFilter === 'Delayed') return isTaskDelayed(t);
      if (taskStatusFilter !== 'all' && t.task_status !== taskStatusFilter) return false;
      return true;
    });
  }, [tasks, projectFilter, taskStatusFilter]);

  const handleExportCsv = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (activeTab === 'summary') {
      downloadCsv(
        `sevavardhini-project-summary-${dateStamp}.csv`,
        ['Project Title', 'Domain', 'CSR / Funder', 'Manager', 'Start Date', 'End Date', 'Duration', 'Status', 'Total Tasks', 'Completed Tasks', 'Completion %'],
        projectRows.map((p) => [
          p.pro_title,
          p.pro_domain,
          p.pro_funder || '—',
          p.manager_name,
          p.start_date,
          p.end_date,
          durationDays(p.start_date, p.end_date),
          p.pro_status,
          p.totalTasks,
          p.completedTasks,
          `${p.completionPct}%`,
        ]),
      );
    } else if (activeTab === 'tasks') {
      downloadCsv(
        `sevavardhini-task-status-${dateStamp}.csv`,
        ['Task Title', 'Project', 'Assigned Coordinator', 'Priority', 'Deadline', 'Status', 'Delayed'],
        filteredTasks.map((t) => [
          t.task_title,
          t.pro_title,
          t.assigned_to_name || 'Unassigned',
          t.task_priority,
          t.deadline || '—',
          t.task_status.replace('_', ' '),
          isTaskDelayed(t) ? 'Yes' : 'No',
        ]),
      );
    } else {
      downloadCsv(
        `sevavardhini-completed-projects-${dateStamp}.csv`,
        ['Project Title', 'Domain', 'CSR / Funder', 'Manager', 'Start Date', 'End Date', 'Duration', 'Tasks Completed'],
        completedProjects.map((p) => [
          p.pro_title,
          p.pro_domain,
          p.pro_funder || '—',
          p.manager_name,
          p.start_date,
          p.end_date,
          durationDays(p.start_date, p.end_date),
          `${p.completedTasks}/${p.totalTasks}`,
        ]),
      );
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-muted">
        Generating NGO activity reports...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
        <AlertCircle size={18} />
        <span>{error}</span>
      </div>
    );
  }

  const reportTitle =
    activeTab === 'summary'
      ? 'Project Summary Report'
      : activeTab === 'tasks'
        ? 'Task Status Report'
        : 'Completed Project Report';

  return (
    <div className="space-y-6">
      {/* Print-only Letterhead */}
      <div className="hidden print:flex items-center justify-between border-b border-border pb-4 mb-4">
        <div className="flex items-center gap-3">
          <OrgLogo className="h-12 w-auto" />
          <div>
            <h1 className="text-xl font-heading font-bold text-charcoal">Sevavardhini</h1>
            <p className="text-xs text-muted">{reportTitle}</p>
          </div>
        </div>
        <div className="text-right text-xs text-muted">
          <div>Generated on: {new Date().toLocaleDateString('en-IN', { dateStyle: 'medium' })}</div>
          <div>Total Projects: {projects.length} | Total Tasks: {tasks.length}</div>
        </div>
      </div>

      {/* Header & Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-heading font-semibold text-charcoal">Reports</h1>
          <p className="text-sm text-muted">
            Monitor project summaries, task progress, and completed NGO initiatives.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border bg-white hover:bg-cream text-charcoal text-sm font-medium transition-colors cursor-pointer"
          >
            <FileSpreadsheet size={16} />
            <span>Export CSV</span>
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

      {/* Report Type Selector Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border/70 pb-3 print:hidden">
        <button
          type="button"
          onClick={() => setActiveTab('summary')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer ${
            activeTab === 'summary'
              ? 'bg-saffron text-white shadow-sm'
              : 'bg-cream/60 text-muted hover:text-charcoal hover:bg-cream'
          }`}
        >
          <BarChart3 size={16} />
          <span>Project Summary Report ({projectRows.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tasks')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer ${
            activeTab === 'tasks'
              ? 'bg-saffron text-white shadow-sm'
              : 'bg-cream/60 text-muted hover:text-charcoal hover:bg-cream'
          }`}
        >
          <ClipboardList size={16} />
          <span>Task Status Report ({tasks.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('completed')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer ${
            activeTab === 'completed'
              ? 'bg-saffron text-white shadow-sm'
              : 'bg-cream/60 text-muted hover:text-charcoal hover:bg-cream'
          }`}
        >
          <FolderCheck size={16} />
          <span>Completed Project Report ({completedProjects.length})</span>
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-border/70 bg-white p-4">
          <span className="text-xs text-muted font-medium">Total Projects</span>
          <p className="text-2xl font-heading font-semibold text-charcoal mt-1">{projects.length}</p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-white p-4">
          <span className="text-xs text-muted font-medium">Ongoing Projects</span>
          <p className="text-2xl font-heading font-semibold text-amber-600 mt-1">
            {projects.filter((p) => p.pro_status === 'Ongoing').length}
          </p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-white p-4">
          <span className="text-xs text-muted font-medium">Completed Projects</span>
          <p className="text-2xl font-heading font-semibold text-emerald-600 mt-1">
            {completedProjects.length}
          </p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-white p-4">
          <span className="text-xs text-muted font-medium">Tasks Completed</span>
          <p className="text-2xl font-heading font-semibold text-charcoal mt-1">
            {tasks.filter((t) => t.task_status === 'Completed').length} / {tasks.length}
          </p>
        </div>
      </div>

      {/* TAB 1: PROJECT SUMMARY REPORT */}
      {activeTab === 'summary' && (
        <div className="rounded-2xl border border-border/70 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border/70 bg-cream/40 flex items-center justify-between">
            <h2 className="text-base font-heading font-semibold text-charcoal">
              Project Summary Report
            </h2>
            <span className="text-xs text-muted">{projectRows.length} projects</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/70 bg-cream/20 text-xs uppercase text-muted">
                  <th className="py-3 px-4">Project Title</th>
                  <th className="py-3 px-4">Domain &amp; Funder</th>
                  <th className="py-3 px-4">Manager</th>
                  <th className="py-3 px-4">Timeline</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Tasks</th>
                  <th className="py-3 px-4">Completion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {projectRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted">
                      No projects available.
                    </td>
                  </tr>
                ) : (
                  projectRows.map((p) => (
                    <tr key={p.pro_id} className="hover:bg-cream/20">
                      <td className="py-3 px-4 font-medium text-charcoal">{p.pro_title}</td>
                      <td className="py-3 px-4 text-xs text-muted">
                        <div className="text-charcoal font-medium">{p.pro_domain}</div>
                        <div>{p.pro_funder ? `CSR: ${p.pro_funder}` : 'Internal / No Funder'}</div>
                      </td>
                      <td className="py-3 px-4 text-charcoal">{p.manager_name}</td>
                      <td className="py-3 px-4 text-xs text-muted">
                        <div>
                          {formatDate(p.start_date)} – {formatDate(p.end_date)}
                        </div>
                        <div className="font-medium text-charcoal">
                          ({durationDays(p.start_date, p.end_date)})
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            p.pro_status === 'Completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : p.pro_status === 'Ongoing'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {p.pro_status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-charcoal">
                        {p.completedTasks}/{p.totalTasks} done
                        {p.delayedTasks > 0 && (
                          <span className="block text-red-600 font-medium">
                            {p.delayedTasks} delayed
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 w-36">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-cream overflow-hidden">
                            <div
                              className="h-full bg-saffron rounded-full"
                              style={{ width: `${p.completionPct}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-charcoal w-9 text-right">
                            {p.completionPct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: TASK STATUS REPORT */}
      {activeTab === 'tasks' && (
        <div className="rounded-2xl border border-border/70 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border/70 bg-cream/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-heading font-semibold text-charcoal">
              Task Status Report ({filteredTasks.length})
            </h2>

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <select
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-charcoal"
              >
                <option value="all">All Projects</option>
                {projects.map((p) => (
                  <option key={p.pro_id} value={String(p.pro_id)}>
                    {p.pro_title}
                  </option>
                ))}
              </select>

              <select
                value={taskStatusFilter}
                onChange={(e) => setTaskStatusFilter(e.target.value)}
                className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-charcoal"
              >
                <option value="all">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="In_Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="Delayed">Delayed (Overdue)</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/70 bg-cream/20 text-xs uppercase text-muted">
                  <th className="py-3 px-4">Task Title</th>
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-4">Assigned Coordinator</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Deadline</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted">
                      No tasks match the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((t) => {
                    const delayed = isTaskDelayed(t);
                    return (
                      <tr key={t.task_id} className="hover:bg-cream/20">
                        <td className="py-3 px-4 font-medium text-charcoal">{t.task_title}</td>
                        <td className="py-3 px-4 text-xs text-muted">{t.pro_title}</td>
                        <td className="py-3 px-4 text-charcoal">
                          {t.assigned_to_name || 'Unassigned'}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-charcoal">
                          {t.task_priority}
                        </td>
                        <td className="py-3 px-4 text-xs text-muted">
                          {formatDate(t.deadline)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                t.task_status === 'Completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : t.task_status === 'In_Progress'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {t.task_status.replace('_', ' ')}
                            </span>
                            {delayed && (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700">
                                Delayed
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: COMPLETED PROJECT REPORT */}
      {activeTab === 'completed' && (
        <div className="rounded-2xl border border-border/70 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border/70 bg-cream/40 flex items-center justify-between">
            <h2 className="text-base font-heading font-semibold text-charcoal">
              Completed Project Report
            </h2>
            <span className="text-xs text-muted">{completedProjects.length} completed</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/70 bg-cream/20 text-xs uppercase text-muted">
                  <th className="py-3 px-4">Project Title</th>
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-4">CSR / Funder</th>
                  <th className="py-3 px-4">Project Manager</th>
                  <th className="py-3 px-4">Period &amp; Duration</th>
                  <th className="py-3 px-4">Tasks Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {completedProjects.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted">
                      No completed projects yet.
                    </td>
                  </tr>
                ) : (
                  completedProjects.map((p) => (
                    <tr key={p.pro_id} className="hover:bg-cream/20">
                      <td className="py-3 px-4 font-medium text-charcoal">{p.pro_title}</td>
                      <td className="py-3 px-4 text-charcoal">{p.pro_domain}</td>
                      <td className="py-3 px-4 text-muted">{p.pro_funder || '—'}</td>
                      <td className="py-3 px-4 text-charcoal">{p.manager_name}</td>
                      <td className="py-3 px-4 text-xs text-muted">
                        <div>
                          {formatDate(p.start_date)} – {formatDate(p.end_date)}
                        </div>
                        <div className="font-medium text-charcoal">
                          ({durationDays(p.start_date, p.end_date)})
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-emerald-700">
                        {p.completedTasks} / {p.totalTasks} ({p.completionPct}%)
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}