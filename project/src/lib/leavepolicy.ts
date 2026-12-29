import type { LeaveBalances, LeaveInput, LeaveRequest, LeaveType, User } from '../types';

export const PUBLIC_HOLIDAYS_2026 = [
  '2026-01-26', // Republic Day
  '2026-03-03', // Maha Shivratri
  '2026-03-25', // Holi
  '2026-04-14', // Ambedkar Jayanti
  '2026-05-01', // Maharashtra Day / Labour Day
  '2026-08-15', // Independence Day
  '2026-09-04', // Ganesh Chaturthi
  '2026-10-02', // Gandhi Jayanti
  '2026-10-20', // Dussehra
  '2026-11-08', // Diwali
  '2026-12-25', // Christmas
];

export const LEAVE_TYPES: LeaveType[] = [
  'Casual Leave',
  'Sick Leave',
  'Earned Leave',
  'Short Leave',
  'Maternity Leave',
  'Paternity Leave',
  'Unpaid Leave',
];

export const POLICY_CONFIG = {
  SL_ANNUAL: 15,
  CL_ANNUAL: 7,
  EL_ANNUAL_PERMANENT: 15,
  SHORT_LEAVE_MONTHLY: 2,
  MATERNITY_WEEKS: 26,
  PATERNITY_DAYS: 5,
  PROBATION_MONTHS: 6,
  SL_ACCUMULATION_CAP: 14,
  EL_ACCUMULATION_CAP_TIER1: 15,
  EL_ACCUMULATION_CAP_TIER2: 30,
  CL_ACCUMULATION_CAP: 0,
  NO_ENCASHMENT: true,
};

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const iso = dateStr.slice(0, 10);
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d);
}

export function formatDateIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isWeekend(dateStr: string): boolean {
  const d = parseDate(dateStr);
  if (!d) return false;
  const day = d.getDay();
  return day === 0 || day === 6;
}

export function isHoliday(dateStr: string): boolean {
  return PUBLIC_HOLIDAYS_2026.includes(dateStr.slice(0, 10));
}

export function calendarDaysBetween(fromStr?: string, toStr?: string): number {
  if (!fromStr || !toStr) return 0;
  const from = parseDate(fromStr);
  const to = parseDate(toStr);
  if (!from || !to) return 0;
  const diffTime = to.getTime() - from.getTime();
  if (diffTime < 0) return 0;
  return Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
}

export function evaluateSandwichRule(
  fromStr: string,
  toStr: string,
  isPreSanctioned = true,
): { applies: boolean; extraDays: number; reason: string } {
  if (isPreSanctioned) {
    return { applies: false, extraDays: 0, reason: '' };
  }

  const from = parseDate(fromStr);
  const to = parseDate(toStr);
  if (!from || !to) return { applies: false, extraDays: 0, reason: '' };

  const dayBefore = new Date(from);
  dayBefore.setDate(dayBefore.getDate() - 1);
  const dayBeforeStr = formatDateIso(dayBefore);

  const dayAfter = new Date(to);
  dayAfter.setDate(dayAfter.getDate() + 1);
  const dayAfterStr = formatDateIso(dayAfter);

  const prevIsOff = isWeekend(dayBeforeStr) || isHoliday(dayBeforeStr);
  const nextIsOff = isWeekend(dayAfterStr) || isHoliday(dayAfterStr);

  if (prevIsOff && nextIsOff) {
    return {
      applies: true,
      extraDays: 2,
      reason: 'CL borders holidays without pre-approval (Sandwich Rule applied).',
    };
  }

  return { applies: false, extraDays: 0, reason: '' };
}

export function computeEffectiveDays(leave: Pick<LeaveInput, 'leave_type' | 'from_date' | 'to_date' | 'is_half_day' | 'is_pre_sanctioned'>): number {
  if (leave.is_half_day) return 0.5;
  const baseDays = calendarDaysBetween(leave.from_date, leave.to_date);
  const sandwich =
    leave.leave_type === 'Casual Leave'
      ? evaluateSandwichRule(leave.from_date, leave.to_date, leave.is_pre_sanctioned !== false)
      : { applies: false, extraDays: 0, reason: '' };
  return baseDays + (sandwich.applies ? sandwich.extraDays : 0);
}

export function validateLeaveApplication(
  f: LeaveInput,
  employee: User,
  balances: LeaveBalances,
  existingLeaves: LeaveRequest[] = [],
): string | null {
  if (!f.from_date || !f.to_date) {
    return 'Start and end dates are required.';
  }
  if (f.to_date < f.from_date) {
    return 'End date cannot be earlier than start date.';
  }
  if (!f.reason || !f.reason.trim()) {
    return 'A specific reason for absence is required.';
  }
  if (f.is_half_day && f.from_date !== f.to_date) {
    return 'Half day leave requires start and end date to match.';
  }

  const duration = f.is_half_day ? 0.5 : calendarDaysBetween(f.from_date, f.to_date);

  // Overlap Rule: Block duplicate or partly overlapping dates (Pending or Approved)
  const overlappingLeave = existingLeaves.find((l) => {
    if (l.user_id !== employee.user_id) return false;
    if (l.status === 'Rejected') return false;

    const lFrom = parseDate(l.from_date);
    const lTo = parseDate(l.to_date);
    const fFrom = parseDate(f.from_date);
    const fTo = parseDate(f.to_date);
    if (!lFrom || !lTo || !fFrom || !fTo) return false;

    return fFrom <= lTo && fTo >= lFrom;
  });

  if (overlappingLeave) {
    return `You already have a ${overlappingLeave.status.toLowerCase()} ${overlappingLeave.leave_type} (${overlappingLeave.from_date} to ${overlappingLeave.to_date}) overlapping these dates.`;
  }

  if (balances.isProbation && f.leave_type !== 'Unpaid Leave') {
    return 'Employees on probation (first 6 months) are not eligible for paid leave. Please apply for Unpaid Leave (subject to CEO/GM approval).';
  }

  if (f.leave_type === 'Casual Leave') {
    if (duration > 3) {
      return 'Casual Leave cannot exceed 3 consecutive days at a time.';
    }
    if (duration > balances.CL.balance) {
      return `Insufficient Casual Leave balance. You only have ${balances.CL.balance} CL remaining.`;
    }
  }

  if (f.leave_type === 'Earned Leave') {
    if (f.is_half_day || duration < 1) {
      return 'Earned Leave (EL) must be availed for a minimum of 1 full day.';
    }
    if (duration > balances.EL.balance) {
      return `Insufficient Earned Leave balance. You only have ${balances.EL.balance} EL remaining.`;
    }
  }

  if (f.leave_type === 'Sick Leave') {
    if (duration > 3 && !f.has_medical_cert) {
      return 'For Sick Leave exceeding 3 days, a medical certificate issued by a registered doctor is mandatory.';
    }
    if (duration > balances.SL.balance) {
      return `Insufficient Sick Leave balance. You only have ${balances.SL.balance} SL remaining.`;
    }
  }

  if (f.leave_type === 'Short Leave') {
    if (balances.shortLeave.remainingThisMonth <= 0) {
      return 'You have already used your quota of 2 Short Leaves for this calendar month.';
    }
    if (f.from_date !== f.to_date) {
      return 'Short Leave is for a few hours on a single day. Start and end date must match.';
    }
  }

  if (f.leave_type === 'Maternity Leave') {
    if (!balances.ML.eligible) {
      return 'Maternity Leave is eligible only for female regular employees who have completed at least 80 days on rolls.';
    }
    if (duration > balances.ML.balance) {
      return `Maternity leave requested exceeds remaining entitlement (${balances.ML.balance} days).`;
    }
  }

  if (f.leave_type === 'Paternity Leave') {
    if (!balances.PL.eligible) {
      return 'Paternity leave is eligible only for regular male employees who have completed probation.';
    }
    if (duration > 5) {
      return 'Paternity leave is strictly limited to 5 days and must be taken in one continuous spell.';
    }
    if (f.child_birth_date) {
      const birth = parseDate(f.child_birth_date);
      const leaveStart = parseDate(f.from_date);
      if (birth && leaveStart) {
        const daysSinceBirth = (leaveStart.getTime() - birth.getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceBirth > 90 || daysSinceBirth < 0) {
          return "Paternity leave must be availed within 90 days from the child's date of birth.";
        }
      }
    }
  }

  const conflictingAdjacent = existingLeaves.find((l) => {
    if (l.user_id !== employee.user_id) return false;
    if (l.status === 'Rejected') return false;
    const combinable: LeaveType[] = ['Casual Leave', 'Sick Leave', 'Earned Leave'];
    if (!combinable.includes(l.leave_type) || !combinable.includes(f.leave_type) || l.leave_type === f.leave_type) {
      return false;
    }

    const lFrom = parseDate(l.from_date);
    const lTo = parseDate(l.to_date);
    const fFrom = parseDate(f.from_date);
    const fTo = parseDate(f.to_date);
    if (!lFrom || !lTo || !fFrom || !fTo) return false;

    const gapAfterExisting = Math.abs((fFrom.getTime() - lTo.getTime()) / (1000 * 60 * 60 * 24));
    const gapBeforeExisting = Math.abs((lFrom.getTime() - fTo.getTime()) / (1000 * 60 * 60 * 24));
    return gapAfterExisting <= 1 || gapBeforeExisting <= 1;
  });

  if (conflictingAdjacent) {
    return `Policy Notice: ${f.leave_type} cannot be combined directly with adjacent ${conflictingAdjacent.leave_type} without CEO/GM special approval.`;
  }

  return null;
}
