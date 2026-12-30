import { useEffect, useMemo, useRef, useState } from 'react';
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
import { useLookups } from '../useLookups';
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
import type { Task, TaskStatus, TaskPriority, TaskPhoto } from '../types';

const STATUS_FILTERS: ('All' | TaskStatus)[] = ['All', 'Pending', 'In_Progress', 'Completed'];
const PRIORITY_FILTERS: ('All' | TaskPriority)[] = ['All', 'Low', 'Medium', 'High'];


// Shrinks camera photos (often several MB) to a JPEG of at most 1280px
async function compressImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.75);
}

function getCoords(): Promise<{ latitude: number | null; longitude: number | null }> {
  const none = { latitude: null, longitude: null };
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(none);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(none),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });
}

function isTaskOverdue(t: Task): boolean {
  if (!t.deadline || t.task_status === 'Completed') return false;
  const due = new Date(t.deadline + (t.deadline.length === 10 ? 'T23:59:59' : ''));
  return !Number.isNaN(due.getTime()) && due.getTime() < Date.now();
}

export function TasksScreen() {
  const { user } = useAuth();
  const canUploadPhoto = user?.role === 'Coordinator'; // Project Officer only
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

  const { lookups } = useLookups();
  const OVERDUE_REASONS = lookups.delay_reasons;
  const [overdueTarget, setOverdueTarget] = useState<{ task: Task; nextStatus: TaskStatus } | null>(null);
  const [overdueReason, setOverdueReason] = useState('');
  const [overdueRemark, setOverdueRemark] = useState('');
  const [savingOverdue, setSavingOverdue] = useState(false);

  // Photo + geotag of the task open in the details window (saved on the server)
  const [evidence, setEvidence] = useState<TaskPhoto | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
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

  async function changeStatus(task: Task, next: TaskStatus) {
    if (next === task.task_status) return;

    const isOfficer = user?.role === 'Coordinator';
    if (isOfficer && isTaskOverdue(task)) {
      setOverdueTarget({ task, nextStatus: next });
      setOverdueReason(task.latest_reason ?? '');
      setOverdueRemark('');
      return;
    }

    setOptimisticStatuses((prev) => ({ ...prev, [task.task_id]: next }));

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
    if (overdueReason === 'Other' && !overdueRemark.trim()) {
      notify('Please describe the reason in the remark when you choose "Other".', 'error');
      return;
    }
    setSavingOverdue(true);
    try {
      await api.tasks.updateStatus(overdueTarget.task.task_id, overdueTarget.nextStatus, {
        remark_reason: overdueReason,
        ...(overdueRemark.trim() ? { remark: overdueRemark.trim() } : {}),
      });
      await reload();
      notify(`Task marked ${taskStatusDisplay(overdueTarget.nextStatus)} with delay reason.`);
      setOverdueTarget(null);
    } catch (err) {
      notify(err instanceof ApiRequestError ? err.message : 'Cannot reach the server, please try again', 'error');
    } finally {
      setSavingOverdue(false);
    }
  }

  const viewingId = viewingTask?.task_id;
  const openTaskId = useRef<number | undefined>(undefined);

  useEffect(() => {
    openTaskId.current = viewingId;
    setEvidence(null);
    if (!viewingId) return;
    let active = true;
    setPhotoLoading(true);
    api.tasks
      .getPhoto(viewingId)
      .then((r) => {
        if (active) setEvidence(r.photo);
      })
      .catch(() => {
        if (active) notify('Could not load the photo.', 'error');
      })
      .finally(() => {
        if (active) setPhotoLoading(false);
      });
    return () => {
      active = false;
    };
  }, [viewingId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handlePhotoUpload(task: Task, file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('Please select an image file.', 'error');
      return;
    }

    setUploadingTaskId(task.task_id);
    try {
      const [image, coords] = await Promise.all([compressImage(file), getCoords()]);
      const res = await api.tasks.uploadPhoto(task.task_id, { image, ...coords });
      if (openTaskId.current === task.task_id) setEvidence(res.photo);
      notify(
        coords.latitude !== null
          ? 'Photo saved with GPS location!'
          : 'Photo saved (location unavailable or denied).'
      );
      await reload();
    } catch (err) {
      notify(err instanceof ApiRequestError ? err.message : 'Failed to process photo.', 'error');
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

  const viewingEvidence = evidence;
  const canUploadViewing =
    !!viewingTask &&
    user?.role === 'Coordinator' &&
    viewingTask.task_assigned_to === user?.user_id;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/70">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-semibold text-charcoal">Tasks Board</h1>
          <p className="text-sm text-muted mt-0.5">Track and manage tasks across your projects.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-orange-600 transition-colors cursor-pointer self-start sm:self-auto"
          >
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

            return (
              <div
                key={t.task_id}
                className={`p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-cream/50 transition-colors ${
                  isCompleted ? 'bg-cream/30' : ''
                }`}
              >
                <div className="flex items-start gap-3.5 flex-1">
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
                      {t.has_photo && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                          <Camera size={11} /> Photo Attached
                          {t.photo_has_gps ? ' • GPS' : ''}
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
                    {t.latest_reason && (
                      <p className="text-[11px] text-red-700 mt-1">
                        <strong>Delay Reason:</strong> {t.latest_reason}
                        {t.latest_remark ? ` — ${t.latest_remark}` : ''}
                      </p>
                    )}
                    {showRemarks && <TaskRemarks task={t} />}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-center">
                  <div className="flex flex-col items-start gap-0.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted pl-0.5">
                      Status
                    </span>
                    {canToggle ? (
                      <select
                        value={t.task_status}
                        onChange={(e) => changeStatus(t, e.target.value as TaskStatus)}
                        className="w-auto mb-0 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-border bg-white text-charcoal cursor-pointer shrink-0"
                        aria-label="Update task status"
                      >
                        <option value="Pending">Pending</option>
                        <option value="In_Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                      </select>
                    ) : (
                      <span className={`badge transition-all duration-200 ${taskStatusBadgeClass(t.task_status)}`}>
                        {taskStatusDisplay(t.task_status)}
                      </span>
                    )}
                  </div>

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
                    className="btn-blue text-xs"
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

              {photoLoading ? (
                <p className="text-xs text-muted text-center py-4">Loading photo…</p>
              ) : viewingEvidence ? (
                <div className="space-y-3">
                  <img
                    src={viewingEvidence.image}
                    alt="Field photo"
                    className="w-full max-h-72 object-cover rounded-xl border border-stone-200"
                  />
                  <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 text-xs text-stone-700 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <Clock size={14} className="text-stone-500" />
                      <span>
                        <strong>Uploaded:</strong>{' '}
                        {new Date(viewingEvidence.captured_at).toLocaleString()}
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
              <label className="field-label">Remark {overdueReason === 'Other' ? '*' : '(Optional)'}</label>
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