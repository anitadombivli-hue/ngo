import { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  ListTodo,
  Pencil,
  Trash2,
  AlertTriangle,
  Camera,
  MapPin,
  Eye,
  Clock,
} from 'lucide-react';
import { useAuth } from '../auth';
import { api, ApiRequestError } from '../api';
import { usePortfolio } from '../usePortfolio';
import { useToast } from '../components/Toast';
import { confirm } from '../components/Confirm';
import { InlineLoader, ErrorState, EmptyState, Spinner } from '../components/Feedback';
import { TaskFormModal } from '../components/TaskFormModal';
import { TaskRemarks } from '../components/TaskRemarks';
import { Modal } from '../components/Modal';
import {
  taskStatusBadgeClass,
  taskStatusDisplay,
  priorityBadgeClass,
  formatDate,
} from '../lib/format';
import type { Task, TaskStatus, TaskPriority } from '../types';

const STATUS_FILTERS: ('All' | TaskStatus)[] = ['All', 'Pending', 'In_Progress', 'Completed'];
const PRIORITY_FILTERS: ('All' | TaskPriority)[] = ['All', 'Low', 'Medium', 'High'];

const OVERDUE_REASONS = [
  'Field / Weather Delay',
  'Stakeholder / Partner Delay',
  'Budget / Resource Constraint',
  'Dependency on Another Task',
  'Scope Change',
  'Staffing / Availability',
  'Other',
];

interface TaskEvidence {
  photoUrl: string;
  fileName: string;
  latitude: number | null;
  longitude: number | null;
  capturedAt: string;
}

function isTaskOverdue(t: Task): boolean {
  if (!t.deadline || t.task_status === 'Completed') return false;
  const due = new Date(t.deadline + (t.deadline.length === 10 ? 'T23:59:59' : ''));
  return !Number.isNaN(due.getTime()) && due.getTime() < Date.now();
}

function AnimatedTick({ checked }: { checked: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-3.5 w-3.5 transition-all duration-200 ${
        checked ? 'opacity-100 scale-100' : 'opacity-0 scale-50'
      }`}
    >
      <polyline
        points="20 6 9 17 4 12"
        style={{
          strokeDasharray: 24,
          strokeDashoffset: checked ? 0 : 24,
          transition: 'stroke-dashoffset 250ms ease-out',
        }}
      />
    </svg>
  );
}

export function TasksScreen() {
  const { user } = useAuth();
  const { notify } = useToast();
  const { tasks, projects, loading, error, reload } = usePortfolio();
  const isAdmin = user?.role === 'Admin';
  const isPM = user?.role === 'Project_Manager';
  const canManage = isAdmin || isPM;

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | TaskStatus>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');
  const [projectFilter, setProjectFilter] = useState<'All' | number>('All');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);

  const [optimisticStatuses, setOptimisticStatuses] = useState<Record<number, TaskStatus>>({});
  const [animatingId, setAnimatingId] = useState<number | null>(null);

  const [overdueTarget, setOverdueTarget] = useState<{ task: Task; nextStatus: TaskStatus } | null>(null);
  const [overdueReason, setOverdueReason] = useState('');
  const [overdueRemark, setOverdueRemark] = useState('');
  const [savingOverdue, setSavingOverdue] = useState(false);

  // Local photo + geotag storage (keyed by task_id) until backend upload endpoint is live
  const [evidenceMap, setEvidenceMap] = useState<Record<number, TaskEvidence>>({});
  const [uploadingTaskId, setUploadingTaskId] = useState<number | null>(null);
  const [viewingTask, setViewingTask] = useState<Task | null>(null);

  // Hidden file input ref so global CSS never breaks the upload button
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const displayTasks = useMemo(() => {
    return tasks.map((t) =>
      optimisticStatuses[t.task_id]
        ? { ...t, task_status: optimisticStatuses[t.task_id] }
        : t
    );
  }, [tasks, optimisticStatuses]);

  const filtered = useMemo(() => {
    return displayTasks.filter((t) => {
      if (statusFilter !== 'All' && t.task_status !== statusFilter) return false;
      if (priorityFilter !== 'All' && t.task_priority !== priorityFilter) return false;
      if (projectFilter !== 'All' && t.project_id !== projectFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          t.task_title.toLowerCase().includes(q) ||
          t.task_description.toLowerCase().includes(q) ||
          (t.pro_title ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [displayTasks, statusFilter, priorityFilter, projectFilter, query]);

  async function cycleStatus(task: Task) {
    const next: TaskStatus =
      task.task_status === 'Pending' ? 'In_Progress' : task.task_status === 'In_Progress' ? 'Completed' : 'Pending';

    const isOfficer = user?.role === 'Coordinator';
    if (isOfficer && isTaskOverdue(task)) {
      setOverdueTarget({ task, nextStatus: next });
      setOverdueReason(task.overdue_reason ?? '');
      setOverdueRemark(task.overdue_remark ?? '');
      return;
    }

    setOptimisticStatuses((prev) => ({ ...prev, [task.task_id]: next }));
    if (next === 'Completed') {
      setAnimatingId(task.task_id);
      setTimeout(() => setAnimatingId((curr) => (curr === task.task_id ? null : curr)), 350);
    }

    try {
      await api.tasks.updateStatus(task.task_id, next);
      await reload();
      setOptimisticStatuses((prev) => {
        const copy = { ...prev };
        delete copy[task.task_id];
        return copy;
      });
      notify(`Task marked ${taskStatusDisplay(next)}.`);
    } catch (err) {
      setOptimisticStatuses((prev) => {
        const copy = { ...prev };
        delete copy[task.task_id];
        return copy;
      });
      notify(err instanceof ApiRequestError ? err.message : 'Cannot reach the server, please try again', 'error');
    }
  }

  async function submitOverdueUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!overdueTarget) return;
    if (!overdueReason.trim()) {
      notify('Please select a reason for the delay.', 'error');
      return;
    }
    setSavingOverdue(true);
    try {
      await api.tasks.updateStatus(overdueTarget.task.task_id, overdueTarget.nextStatus, {
        overdue_reason: overdueReason,
        overdue_remark: overdueRemark.trim(),
      });
      const logText = `[Delayed - ${overdueReason}]${overdueRemark.trim() ? ` ${overdueRemark.trim()}` : ''}`;
      await api.tasks.addRemark(overdueTarget.task.task_id, logText).catch(() => {});
      await reload();
      notify(`Task marked ${taskStatusDisplay(overdueTarget.nextStatus)} with delay reason.`);
      setOverdueTarget(null);
    } catch (err) {
      notify(err instanceof ApiRequestError ? err.message : 'Cannot reach the server, please try again', 'error');
    } finally {
      setSavingOverdue(false);
    }
  }

  async function handlePhotoUpload(task: Task, file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('Please select an image file.', 'error');
      return;
    }

    setUploadingTaskId(task.task_id);
    try {
      const photoUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read image'));
        reader.readAsDataURL(file);
      });

      const coords = await new Promise<{ latitude: number | null; longitude: number | null }>((resolve) => {
        if (!navigator.geolocation) {
          resolve({ latitude: null, longitude: null });
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
          () => resolve({ latitude: null, longitude: null }),
          { enableHighAccuracy: true, timeout: 5000 }
        );
      });

      const evidence: TaskEvidence = {
        photoUrl,
        fileName: file.name,
        latitude: coords.latitude,
        longitude: coords.longitude,
        capturedAt: new Date().toISOString(),
      };

      setEvidenceMap((prev) => ({ ...prev, [task.task_id]: evidence }));
      notify(
        coords.latitude !== null
          ? 'Photo uploaded with GPS location!'
          : 'Photo uploaded (location unavailable or denied).'
      );
    } catch {
      notify('Failed to process photo.', 'error');
    } finally {
      setUploadingTaskId(null);
    }
  }

  async function handleDelete(task: Task) {
    const ok = await confirm({
      title: 'Delete Task',
      message: `Delete "${task.task_title}"? This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.tasks.remove(task.task_id);
      notify('Task deleted.');
      await reload();
    } catch (err) {
      notify(err instanceof ApiRequestError ? err.message : 'Cannot reach the server, please try again', 'error');
    }
  }

  function openEdit(t: Task) {
    setEditing(t);
    setFormOpen(true);
  }
  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  if (loading) return <InlineLoader label="Loading tasks…" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const viewingEvidence = viewingTask ? evidenceMap[viewingTask.task_id] : undefined;
  const canUploadViewing =
    !!viewingTask &&
    (canManage || (user?.role === 'Coordinator' && viewingTask.task_assigned_to === user?.user_id));

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/70">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-semibold text-charcoal">Tasks Board</h1>
          <p className="text-sm text-muted mt-0.5">Track and manage tasks across your projects.</p>
        </div>
        {canManage && (
          <button type="button" onClick={openCreate} className="btn-primary self-start sm:self-auto">
            <Plus size={18} /> New Task
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 flex-1 focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/20">
          <Search size={16} className="shrink-0 text-stone-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks..."
            className="w-full !border-0 !bg-transparent !p-0 !m-0 !shadow-none !rounded-none text-sm text-stone-800 placeholder:text-stone-400 focus:!outline-none focus:!ring-0"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto">
          <select
            value={projectFilter}
            onChange={(e) =>
              setProjectFilter(e.target.value === 'All' ? 'All' : Number(e.target.value))
            }
            className="field-select w-auto"
          >
            <option value="All">All Projects</option>
            {projects.map((p) => (
              <option key={p.pro_id} value={p.pro_id}>
                {p.pro_title}
              </option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
            className="field-select w-auto"
          >
            {PRIORITY_FILTERS.map((p) => (
              <option key={p} value={p}>
                {p === 'All' ? 'All Priorities' : p}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              statusFilter === s ? 'bg-charcoal text-white' : 'bg-white text-muted border border-border'
            }`}
          >
            {s === 'In_Progress' ? 'In Progress' : s}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No tasks found" subtitle="Try adjusting your filters." icon={<ListTodo size={24} />} />
      ) : (
        <div className="card divide-y divide-border/60 overflow-hidden">
          {filtered.map((t) => {
            const isCompleted = t.task_status === 'Completed';
            const overdue = isTaskOverdue(t);
            const isOfficer = user?.role === 'Coordinator';
            const canToggle = canManage || (isOfficer && t.task_assigned_to === user?.user_id);
            const showRemarks = isOfficer && t.task_assigned_to === user?.user_id;
            const isPopping = animatingId === t.task_id;
            const evidence = evidenceMap[t.task_id];

            return (
              <div
                key={t.task_id}
                className={`p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-cream/50 transition-colors ${
                  isCompleted ? 'bg-cream/30' : ''
                }`}
              >
                <div className="flex items-start gap-3.5 flex-1">
                  {canToggle ? (
                    <button
                      type="button"
                      onClick={() => cycleStatus(t)}
                      className={`mt-0.5 w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all duration-200 cursor-pointer shrink-0 ${
                        isCompleted
                          ? 'bg-saffron border-saffron text-white'
                          : 'border-border hover:border-saffron bg-white'
                      } ${isPopping ? 'scale-125' : 'scale-100'}`}
                      aria-label="Toggle task status"
                      title="Cycle status: Pending → In Progress → Completed"
                    >
                      <AnimatedTick checked={isCompleted} />
                    </button>
                  ) : (
                    <span
                      className={`mt-0.5 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all duration-200 ${
                        isCompleted ? 'bg-saffron border-saffron text-white' : 'border-border bg-white'
                      }`}
                    >
                      <AnimatedTick checked={isCompleted} />
                    </span>
                  )}

                  <div className="flex-1 w-full">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h4
                        className={`text-sm font-semibold text-charcoal transition-colors duration-200 ${
                          isCompleted ? 'line-through text-muted' : ''
                        }`}
                      >
                        {t.task_title}
                      </h4>
                      <span className={`badge ${priorityBadgeClass(t.task_priority)}`}>{t.task_priority}</span>
                      {overdue && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700">
                          <AlertTriangle size={11} /> Overdue
                        </span>
                      )}
                      {evidence && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                          <Camera size={11} /> Photo Attached
                          {evidence.latitude !== null ? ' • GPS' : ''}
                        </span>
                      )}
                    </div>
                    {t.task_description && (
                      <p className="text-xs text-muted mb-1.5 line-clamp-1">{t.task_description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                      <span className="font-medium text-charcoal">{t.pro_title}</span>
                      <span>•</span>
                      <span>Project Officer: {t.assigned_to_name ?? 'Unassigned'}</span>
                      <span>•</span>
                      <span>Due {formatDate(t.deadline)}</span>
                    </div>
                    {t.overdue_reason && (
                      <p className="text-[11px] text-red-700 mt-1">
                        <strong>Delay Reason:</strong> {t.overdue_reason}
                        {t.overdue_remark ? ` — ${t.overdue_remark}` : ''}
                      </p>
                    )}
                    {showRemarks && <TaskRemarks task={t} />}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-center">
                  <span className={`badge transition-all duration-200 ${taskStatusBadgeClass(t.task_status)}`}>
                    {taskStatusDisplay(t.task_status)}
                  </span>

                  <button
                    type="button"
                    onClick={() => setViewingTask(t)}
                    className="w-8 h-8 rounded-lg text-muted hover:text-charcoal hover:bg-cream flex items-center justify-center cursor-pointer"
                    title="View task details & photo"
                  >
                    <Eye size={16} />
                  </button>

                  {canManage && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        className="w-8 h-8 rounded-lg text-muted hover:text-saffron hover:bg-cream flex items-center justify-center cursor-pointer"
                        title="Edit task"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(t)}
                        className="w-8 h-8 rounded-lg text-muted hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                        title="Delete task"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Single hidden file input triggered cleanly by the button inside the modal */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && viewingTask) handlePhotoUpload(viewingTask, file);
          e.target.value = '';
        }}
      />

      <TaskFormModal open={formOpen} onClose={() => setFormOpen(false)} editing={editing} />

      {/* View Details Modal (Photo + Geotag) */}
      <Modal
        open={!!viewingTask}
        onClose={() => setViewingTask(null)}
        title={viewingTask ? viewingTask.task_title : 'Task Details'}
        size="md"
      >
        {viewingTask && (
          <div className="space-y-4">
            <div className="text-sm text-stone-700 space-y-1">
              <p>
                <strong>Project:</strong> {viewingTask.pro_title}
              </p>
              <p>
                <strong>Assigned to:</strong> {viewingTask.assigned_to_name ?? 'Unassigned'}
              </p>
              <p>
                <strong>Status:</strong> {taskStatusDisplay(viewingTask.task_status)} &nbsp;•&nbsp;
                <strong>Due:</strong> {formatDate(viewingTask.deadline)}
              </p>
              {viewingTask.task_description && (
                <p className="text-stone-600 pt-1">{viewingTask.task_description}</p>
              )}
            </div>

            <div className="border-t border-border/70 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-charcoal flex items-center gap-1.5">
                  <Camera size={16} className="text-orange-600" /> Field Photo & Geotag
                </h4>
                {canUploadViewing && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingTaskId === viewingTask.task_id}
                    className="btn-primary text-xs px-3 py-1.5"
                  >
                    {uploadingTaskId === viewingTask.task_id ? (
                      <Spinner size={14} className="border-white border-t-transparent" />
                    ) : (
                      <Camera size={14} />
                    )}
                    {viewingEvidence ? 'Replace Photo' : 'Upload Photo'}
                  </button>
                )}
              </div>

              {viewingEvidence ? (
                <div className="space-y-3">
                  <img
                    src={viewingEvidence.photoUrl}
                    alt={viewingEvidence.fileName}
                    className="w-full max-h-72 object-cover rounded-xl border border-stone-200"
                  />
                  <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 text-xs text-stone-700 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <Clock size={14} className="text-stone-500" />
                      <span>
                        <strong>Captured:</strong>{' '}
                        {new Date(viewingEvidence.capturedAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MapPin size={14} className="text-orange-600" />
                      {viewingEvidence.latitude !== null && viewingEvidence.longitude !== null ? (
                        <span>
                          <strong>GPS:</strong> {viewingEvidence.latitude.toFixed(6)},{' '}
                          {viewingEvidence.longitude.toFixed(6)}{' '}
                          <a
                            href={`https://www.google.com/maps?q=${viewingEvidence.latitude},${viewingEvidence.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-orange-600 hover:underline font-medium ml-1"
                          >
                            Open in Google Maps
                          </a>
                        </span>
                      ) : (
                        <span className="text-stone-500">Location not available for this upload.</span>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-stone-50 border border-dashed border-stone-300 p-6 text-center text-xs text-stone-500">
                  No field photo uploaded yet. Click <strong>Upload Photo</strong> above to attach one with GPS location.
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Overdue Task Reason Modal (Project Officers) */}
      <Modal
        open={!!overdueTarget}
        onClose={() => setOverdueTarget(null)}
        title="Update Overdue Task"
        size="sm"
      >
        {overdueTarget && (
          <form onSubmit={submitOverdueUpdate} className="space-y-4">
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-800">
              <p className="font-semibold">{overdueTarget.task.task_title}</p>
              <p className="mt-0.5">
                Updating to <strong>{taskStatusDisplay(overdueTarget.nextStatus)}</strong> (past due{' '}
                {formatDate(overdueTarget.task.deadline)}). Please provide a reason for the delay.
              </p>
            </div>

            <div>
              <label className="field-label">Reason for Delay *</label>
              <select
                className="field-select"
                value={overdueReason}
                onChange={(e) => setOverdueReason(e.target.value)}
                required
              >
                <option value="">Select a reason…</option>
                {OVERDUE_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="field-label">Remark (Optional)</label>
              <textarea
                className="field-input min-h-[84px] resize-y"
                placeholder="Add context or next steps…"
                value={overdueRemark}
                onChange={(e) => setOverdueRemark(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOverdueTarget(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingOverdue} className="btn-primary">
                {savingOverdue ? <Spinner size={16} className="border-white border-t-transparent" /> : null}
                Save Update
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}