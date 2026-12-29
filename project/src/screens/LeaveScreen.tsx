import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Clock3,
  AlertTriangle,
  Plus,
  Check,
  X,
  HeartPulse,
  Coffee,
  CalendarCheck,
  Baby,
  FileText,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../auth';
import { api, ApiRequestError } from '../api';
import { useToast } from '../components/Toast';
import { confirm } from '../components/Confirm';
import { Modal } from '../components/Modal';
import { InlineLoader, ErrorState, EmptyState } from '../components/Feedback';
import { formatDate, leaveStatusBadgeClass, roleLabel } from '../lib/format';
import {
  LEAVE_TYPES,
  calendarDaysBetween,
  computeEffectiveDays,
  evaluateSandwichRule,
  todayIso,
  validateLeaveApplication,
} from '../lib/leavepolicy';
import type { LeaveBalances, LeaveInput, LeaveRequest, LeaveStatus, LeaveType, User } from '../types';

const STATUS_FILTERS: ('All' | LeaveStatus)[] = ['All', 'Pending', 'Approved', 'Rejected'];

export function LeaveScreen() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canApprove = user?.role === 'Admin' || user?.role === 'Project_Manager';

  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [balances, setBalances] = useState<LeaveBalances | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'All' | LeaveStatus>('All');
  const [formOpen, setFormOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [leavesRes, balancesRes] = await Promise.all([
        api.leaves.list(),
        api.leaves.balances(),
      ]);
      setLeaves(leavesRes.leaves || []);
      setBalances(balancesRes.balances || null);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to load leave records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    if (statusFilter === 'All') return leaves;
    return leaves.filter((l) => l.status === statusFilter);
  }, [leaves, statusFilter]);

  const pendingCount = useMemo(
    () => leaves.filter((l) => l.status === 'Pending').length,
    [leaves],
  );

  async function handleReview(leave: LeaveRequest, status: 'Approved' | 'Rejected') {
    const ok = await confirm({
      title: `${status === 'Approved' ? 'Approve' : 'Reject'} Leave Request`,
      message: `${status === 'Approved' ? 'Approve' : 'Reject'} ${leave.user_name ?? 'this employee'}'s ${leave.leave_type} request (${formatDate(leave.from_date)} – ${formatDate(leave.to_date)})?`,
      confirmLabel: status === 'Approved' ? 'Approve' : 'Reject',
      danger: status === 'Rejected',
    });
    if (!ok) return;

    setBusyId(leave.leave_id);
    try {
      await api.leaves.updateStatus(leave.leave_id, status);
      await loadData();
      notify(`Leave request ${status.toLowerCase()}.`);
    } catch (err) {
      notify(err instanceof ApiRequestError ? err.message : 'Unable to update leave status.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(leave: LeaveRequest) {
    const ok = await confirm({
      title: 'Withdraw Leave Request',
      message: `Cancel your pending ${leave.leave_type} request (${formatDate(leave.from_date)} – ${formatDate(leave.to_date)})?`,
      confirmLabel: 'Withdraw',
      danger: true,
    });
    if (!ok) return;

    setBusyId(leave.leave_id);
    try {
      await api.leaves.cancel(leave.leave_id);
      await loadData();
      notify('Leave request withdrawn.');
    } catch (err) {
      notify(err instanceof ApiRequestError ? err.message : 'Unable to cancel leave request.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <InlineLoader label="Loading leave management…" />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-heading font-semibold text-charcoal">Leave Management</h1>
          <p className="text-sm text-muted mt-0.5">
            {balances?.isProbation
              ? 'Probation period active (first 6 months) — only Unpaid Leave is eligible.'
              : 'Track your leave balances and submit or review leave applications.'}
          </p>
        </div>
       <button
  type="button"
  onClick={() => setFormOpen(true)}
  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold bg-orange-500 text-white hover:bg-orange-600 active:bg-orange-700 shadow-sm transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
>
  <Plus size={18} />
  <span>Apply for Leave</span>
</button>
      </div>

      {/* Leave Balances Grid */}
      {balances && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          <BalanceCard
            label="Casual Leave (CL)"
            entitled={balances.CL.entitled}
            remaining={balances.CL.balance}
            hint="Max 3 consecutive days"
            icon={Coffee}
          />
          <BalanceCard
            label="Sick Leave (SL)"
            entitled={balances.SL.entitled}
            remaining={balances.SL.balance}
            hint="Max accumulation cap 14 days"
            icon={HeartPulse}
          />
          <BalanceCard
            label="Earned Leave (EL)"
            entitled={balances.EL.entitled}
            remaining={balances.EL.balance}
            hint={
              balances.isContract
                ? 'Contract: 1 per 21 worked days'
                : `Cap ${balances.EL.cap} days`
            }
            icon={CalendarCheck}
          />
          <BalanceCard
            label="Short Leave"
            entitled={balances.shortLeave.monthlyLimit}
            remaining={balances.shortLeave.remainingThisMonth}
            hint="2 per calendar month"
            icon={Clock3}
          />
          {balances.ML.eligible && (
            <BalanceCard
              label="Maternity (ML)"
              entitled={`${Math.round(balances.ML.totalDays / 7)} wks`}
              remaining={`${Math.round(balances.ML.balance / 7)} wks`}
              hint="Up to 26 weeks paid"
              icon={Baby}
            />
          )}
          {balances.PL.eligible && (
            <BalanceCard
              label="Paternity (PL)"
              entitled={`${balances.PL.totalDays} days`}
              remaining={`${balances.PL.balance} days`}
              hint="Avail within 90 days"
              icon={Baby}
            />
          )}
          {canApprove && (
            <div className="card p-4 flex items-start justify-between gap-3 border-saffron/40 bg-cream/60">
              <div>
                <p className="text-xs font-medium text-muted">Pending Approvals</p>
                <p className="text-2xl font-heading font-semibold text-saffron mt-1">
                  {pendingCount}
                </p>
                <p className="text-[11px] text-muted mt-1">Awaiting review</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-saffron/15 text-saffron flex items-center justify-center shrink-0">
                <AlertTriangle size={20} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-heading font-semibold text-charcoal">
          {canApprove ? 'All Leave Requests' : 'Your Leave Requests'}
        </h2>
        <div className="flex items-center gap-2 overflow-x-auto">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === s
                  ? 'bg-charcoal text-white border border-charcoal'
                  : 'bg-white text-muted border border-border hover:bg-stone-50'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Requests List */}
      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<CalendarDays size={26} />}
            title="No leave requests"
            subtitle={
              statusFilter === 'All'
                ? 'Submitted leave applications will appear here.'
                : `No ${statusFilter.toLowerCase()} leave requests found.`
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((leave) => {
            const effDays =
              leave.duration ??
              computeEffectiveDays({
                leave_type: leave.leave_type,
                from_date: leave.from_date,
                to_date: leave.to_date,
                is_half_day: leave.is_half_day,
                is_pre_sanctioned: leave.is_pre_sanctioned,
              });
            const isOwner = user?.user_id === leave.user_id;
            const isBusy = busyId === leave.leave_id;

            return (
              <div
                key={leave.leave_id}
                className="card p-4 sm:p-5 border-l-4"
                style={{
                  borderLeftColor:
                    leave.status === 'Approved'
                      ? '#10B981'
                      : leave.status === 'Rejected'
                        ? '#EF4444'
                        : '#F47B20',
                }}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    {canApprove && leave.user_name && (
                      <div className="flex items-center gap-2 text-xs font-semibold text-charcoal">
                        <span>{leave.user_name}</span>
                        {leave.user_role && (
                          <span className="text-[11px] font-normal text-muted">
                            ({roleLabel(leave.user_role)})
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-heading font-semibold text-charcoal">
                        {leave.leave_type}
                      </span>
                      {leave.is_half_day && (
                        <span className="badge bg-cream text-saffron border border-saffron/30">
                          ½ Day ({leave.half_day_session || 'Half Day'})
                        </span>
                      )}
                      {leave.has_medical_cert && (
                        <span className="badge bg-inputbg text-muted border border-border inline-flex items-center gap-1">
                          <FileText size={11} /> Medical Cert
                        </span>
                      )}
                      {leave.is_pre_sanctioned === false && (
                        <span className="badge bg-red-50 text-red-700 border border-red-200">
                          Non-Presanctioned
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <CalendarDays size={14} className="text-saffron" />
                      <span>
                        {formatDate(leave.from_date)}
                        {leave.from_date !== leave.to_date ? ` → ${formatDate(leave.to_date)}` : ''}
                      </span>
                      <span className="font-semibold text-saffron">
                        · {effDays} {effDays === 1 ? 'day' : 'days'}
                      </span>
                    </div>

                    <p className="text-sm text-charcoal/85 pt-0.5">{leave.reason}</p>

                    {leave.reviewed_by_name && leave.status !== 'Pending' && (
                      <p className="text-[11px] text-muted">
                        {leave.status} by {leave.reviewed_by_name}
                        {leave.reviewed_at ? ` on ${formatDate(leave.reviewed_at)}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                    <span className={`badge ${leaveStatusBadgeClass(leave.status)}`}>
                      {leave.status}
                    </span>

                    {leave.status === 'Pending' && (
                      <div className="flex items-center gap-2 mt-1">
                        {canApprove && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReview(leave, 'Approved')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Check size={14} /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReview(leave, 'Rejected')}
                              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <X size={14} /> Reject
                            </button>
                          </>
                        )}
                        {isOwner && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleCancel(leave)}
                            className="btn-ghost !px-2.5 !py-1.5 !text-xs text-muted hover:text-red-600 inline-flex items-center gap-1"
                            title="Withdraw request"
                          >
                            <Trash2 size={14} /> Withdraw
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {user && balances && (
        <LeaveFormModal
          open={formOpen}
          onClose={() => setFormOpen(false)}
          user={user}
          balances={balances}
          existingLeaves={leaves}
          onSubmitted={async () => {
            setFormOpen(false);
            await loadData();
            notify('Leave request submitted.');
          }}
        />
      )}
    </div>
  );
}

function BalanceCard({
  label,
  entitled,
  remaining,
  hint,
  icon: Icon,
}: {
  label: string;
  entitled: number | string;
  remaining: number | string;
  hint: string;
  icon: typeof Coffee;
}) {
  return (
    <div className="card p-4 flex items-start justify-between gap-3">
      <div>
        <p className="text-xs font-medium text-muted">{label}</p>
        <p className="text-2xl font-heading font-semibold text-charcoal mt-1">{entitled}</p>
        <p className="text-xs font-semibold text-saffron mt-0.5">Remaining: {remaining}</p>
        <p className="text-[11px] text-muted mt-1">{hint}</p>
      </div>
      <div className="w-10 h-10 rounded-xl bg-cream text-saffron border border-border flex items-center justify-center shrink-0">
        <Icon size={19} />
      </div>
    </div>
  );
}

function LeaveFormModal({
  open,
  onClose,
  user,
  balances,
  existingLeaves,
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  user: User;
  balances: LeaveBalances;
  existingLeaves: LeaveRequest[];
  onSubmitted: () => Promise<void>;
}) {
  const today = todayIso();
  const [form, setForm] = useState<LeaveInput>({
    leave_type: balances.isProbation ? 'Unpaid Leave' : 'Casual Leave',
    from_date: today,
    to_date: today,
    is_half_day: false,
    half_day_session: 'First Half',
    is_pre_sanctioned: true,
    has_medical_cert: false,
    child_birth_date: '',
    reason: '',
  });
  const [err, setErr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setErr('');
      setForm({
        leave_type: balances.isProbation ? 'Unpaid Leave' : 'Casual Leave',
        from_date: todayIso(),
        to_date: todayIso(),
        is_half_day: false,
        half_day_session: 'First Half',
        is_pre_sanctioned: true,
        has_medical_cert: false,
        child_birth_date: '',
        reason: '',
      });
    }
  }, [open, balances.isProbation]);

  function updateField<K extends keyof LeaveInput>(key: K, value: LeaveInput[K]) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'from_date' && (next.is_half_day || next.leave_type === 'Short Leave')) {
        next.to_date = value as string;
      }
      if (key === 'is_half_day' && value) {
        next.to_date = next.from_date;
      }
      if (key === 'leave_type') {
        if (value === 'Short Leave') {
          next.to_date = next.from_date;
          next.is_half_day = false;
        }
        if (value !== 'Casual Leave' && value !== 'Sick Leave') {
          next.is_half_day = false;
        }
      }
      return next;
    });
    setErr('');
  }

  const daysCount = form.is_half_day ? 0.5 : calendarDaysBetween(form.from_date, form.to_date);
  const sandwichWarning =
    form.leave_type === 'Casual Leave' && !form.is_pre_sanctioned
      ? evaluateSandwichRule(form.from_date, form.to_date, false)
      : { applies: false, extraDays: 0, reason: '' };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validationError = validateLeaveApplication(form, user, balances, existingLeaves);
    if (validationError) {
      setErr(validationError);
      return;
    }

    setSubmitting(true);
    try {
      await api.leaves.apply({
        ...form,
        reason: form.reason.trim(),
        child_birth_date: form.child_birth_date || null,
      });
      await onSubmitted();
    } catch (error) {
      setErr(error instanceof ApiRequestError ? error.message : 'Unable to submit leave request.');
    } finally {
      setSubmitting(false);
    }
  }

  const singleDayOnly = Boolean(form.is_half_day || form.leave_type === 'Short Leave');

  return (
    <Modal open={open} title="Apply for Leave" onClose={onClose} size="md">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label className="field-label">Leave Type</label>
          <select
            className="field-select"
            value={form.leave_type}
            onChange={(e) => updateField('leave_type', e.target.value as LeaveType)}
          >
            {LEAVE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {(form.leave_type === 'Casual Leave' || form.leave_type === 'Sick Leave') && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-inputbg border border-border">
            <label className="flex items-center gap-2 text-sm font-medium text-charcoal cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.is_half_day)}
                onChange={(e) => updateField('is_half_day', e.target.checked)}
                className="rounded border-border text-saffron focus:ring-saffron"
              />
              Apply for ½ Day (Half Day)
            </label>

            {form.is_half_day && (
              <select
                className="px-3 py-1.5 rounded-lg bg-white border border-border text-xs font-medium text-charcoal"
                value={form.half_day_session || 'First Half'}
                onChange={(e) =>
                  updateField('half_day_session', e.target.value as 'First Half' | 'Second Half')
                }
              >
                <option value="First Half">First Half</option>
                <option value="Second Half">Second Half</option>
              </select>
            )}
          </div>
        )}

        <div className={`grid gap-3 ${singleDayOnly ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
          <div>
            <label className="field-label">{singleDayOnly ? 'Date' : 'From'}</label>
            <input
              type="date"
              className="field-input"
              value={form.from_date}
              onChange={(e) => updateField('from_date', e.target.value)}
            />
          </div>
          {!singleDayOnly && (
            <div>
              <label className="field-label">To</label>
              <input
                type="date"
                className="field-input"
                value={form.to_date}
                onChange={(e) => updateField('to_date', e.target.value)}
              />
            </div>
          )}
        </div>

        {form.leave_type === 'Casual Leave' && (
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs font-medium text-charcoal cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_pre_sanctioned !== false}
                onChange={(e) => updateField('is_pre_sanctioned', e.target.checked)}
              />
              Pre-sanctioned (Prior approval obtained)
            </label>
            {!form.is_pre_sanctioned && (
              <p className="text-xs text-red-600 flex items-center gap-1.5">
                <AlertTriangle size={13} />
                Sandwich rule applies: intervening weekends/holidays may be deducted if not pre-approved.
              </p>
            )}
            {sandwichWarning.applies && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {sandwichWarning.reason} (+{sandwichWarning.extraDays} days penalty)
              </p>
            )}
          </div>
        )}

        {form.leave_type === 'Sick Leave' && daysCount > 3 && (
          <div className="p-3 rounded-xl bg-cream border border-saffron/40 space-y-1">
            <label className="flex items-center gap-2 text-xs font-semibold text-charcoal cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.has_medical_cert)}
                onChange={(e) => updateField('has_medical_cert', e.target.checked)}
              />
              Doctor&apos;s Medical Certificate Attached (Mandatory for &gt; 3 days)
            </label>
            <p className="text-[11px] text-muted">
              Sick Leave exceeding 3 days requires a medical certificate issued by a registered doctor.
            </p>
          </div>
        )}

        {(form.leave_type === 'Paternity Leave' || form.leave_type === 'Maternity Leave') && (
          <div>
            <label className="field-label">
              {form.leave_type === 'Paternity Leave'
                ? "Child's Date of Birth (Must be within 90 days)"
                : 'Expected or Actual Delivery Date'}
            </label>
            <input
              type="date"
              className="field-input"
              value={form.child_birth_date || ''}
              onChange={(e) => updateField('child_birth_date', e.target.value)}
            />
          </div>
        )}

        <div>
          <label className="field-label">Reason for Absence</label>
          <textarea
            rows={3}
            className="field-input resize-y"
            value={form.reason}
            placeholder="Please state the specific reason for absence..."
            onChange={(e) => updateField('reason', e.target.value)}
          />
        </div>

        <div className="flex items-center justify-between text-xs text-muted pt-1">
          <span>
            Total Duration:{' '}
            <strong className="text-charcoal">
              {form.is_half_day
                ? '0.5 day'
                : `${daysCount} ${daysCount === 1 ? 'day' : 'days'}`}
            </strong>
          </span>
          <span className="font-semibold text-saffron">
            {form.leave_type === 'Casual Leave' && `CL Balance: ${balances.CL.balance} left`}
            {form.leave_type === 'Sick Leave' && `SL Balance: ${balances.SL.balance} left`}
            {form.leave_type === 'Earned Leave' && `EL Balance: ${balances.EL.balance} left`}
            {form.leave_type === 'Short Leave' &&
              `${balances.shortLeave.remainingThisMonth} Short Leaves left this month`}
          </span>
        </div>

        {err && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
            {err}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-full text-sm font-semibold border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-sm font-semibold bg-orange-500 text-white hover:bg-orange-600 active:bg-orange-700 disabled:opacity-60 disabled:cursor-not-allowed shadow-sm transition-colors cursor-pointer"
          >
            <Check size={16} />
            <span>{submitting ? 'Submitting…' : 'Submit Request'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}