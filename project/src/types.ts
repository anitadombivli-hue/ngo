export type Role = 'Admin' | 'Project_Manager' | 'Coordinator';

export type EmploymentType = 'permanent' | 'probation' | 'contract';
export type Gender = 'male' | 'female' | 'other';

export interface User {
  user_id: number;
  user_name: string;
  email: string;
  role: Role;
  user_created_at?: string;
  joined_date?: string | null;
  gender?: Gender | null;
  employment_type?: EmploymentType;
  contract_working_days?: number;
}

export type ProjectStatus = 'Planning' | 'Ongoing' | 'Completed';

export interface Coordinator {
  user_id: number;
  user_name: string;
}

export interface Project {
  pro_id: number;
  pro_title: string;
  pro_description: string;
  pro_domain: string;
  pro_funder?: string | null;
  pro_status: ProjectStatus;
  start_date: string;
  end_date: string;
  pro_managed_by: number;
  manager_name: string;
  coordinators: Coordinator[];
  pro_location: string;
  partners: string[];
  pro_details?: string | null;
  duration_days?: number | null;
}

export interface ProjectInput {
  pro_title?: string;
  pro_description?: string;
  pro_domain?: string;
  pro_funder?: string;
  pro_status?: ProjectStatus;
  start_date?: string;
  end_date?: string;
  pro_managed_by?: number;
  coordinator_ids?: number[];
  pro_location?: string;
  partners?: string[];
  pro_details?: string;
}

export type TaskStatus = 'Pending' | 'In_Progress' | 'Completed';
export type TaskPriority = 'Low' | 'Medium' | 'High';

export interface Task {
  has_photo?: boolean;
  photo_has_gps?: boolean;
  task_id: number;
  project_id: number;
  pro_title: string;
  task_title: string;
  task_description: string;
  task_assigned_to: number | null;
  assigned_to_name: string | null;
  task_status: TaskStatus;
  task_priority: TaskPriority;
  deadline: string | null;
  // Delay tracking (from the backend)
  latest_reason?: string | null;
  latest_remark?: string | null;
  remark_required?: boolean;
}

export interface TaskInput {
  project_id?: number;
  task_title?: string;
  task_description?: string;
  task_assigned_to?: number | null;
  task_priority?: TaskPriority;
  deadline?: string | null;
  task_status?: TaskStatus;
}

export interface TaskRemark {
  remark_id: number;
  task_id: number;
  remark: string;
  remark_text?: string;
  remark_reason?: string | null;
  remark_by?: string | null;
  created_by?: number;
  created_by_name?: string | null;
  created_at: string | null;
}

export interface Lookups {
  domains: string[];
  funders: string[]; // first entry is always 'NA'
  partners: { partner_id: number; partner_name: string }[];
  delay_reasons: string[];
}

export interface DelayedOverview {
  success: boolean;
  total_delayed: number;
  count: number;
  reasons: { reason: string; count: number }[];
  tasks: Task[];
}

export interface ApiError {
  message: string;
  errors?: Record<string, string> | string[];
}

export type LeaveType =
  | 'Casual Leave'
  | 'Sick Leave'
  | 'Earned Leave'
  | 'Short Leave'
  | 'Maternity Leave'
  | 'Paternity Leave'
  | 'Unpaid Leave';

export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected';

export interface LeaveRequest {
  leave_id: number;
  user_id: number;
  user_name?: string;
  email?: string;
  user_role?: Role;
  leave_type: LeaveType;
  from_date: string;
  to_date: string;
  duration: number;
  is_half_day: boolean;
  half_day_session?: 'First Half' | 'Second Half' | null;
  is_pre_sanctioned: boolean;
  has_medical_cert: boolean;
  child_birth_date?: string | null;
  reason: string;
  status: LeaveStatus;
  reviewed_by?: number | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  created_at?: string;
}

export interface LeaveInput {
  leave_type: LeaveType;
  from_date: string;
  to_date: string;
  is_half_day?: boolean;
  half_day_session?: 'First Half' | 'Second Half' | null;
  is_pre_sanctioned?: boolean;
  has_medical_cert?: boolean;
  child_birth_date?: string | null;
  reason: string;
}

export interface LeaveQuotaBalance {
  entitled: number;
  used: number;
  balance: number;
  cap: number;
}

export interface LeaveBalances {
  isProbation: boolean;
  isContract: boolean;
  yearsWorked: number;
  noEncashment: boolean;
  CL: LeaveQuotaBalance;
  SL: LeaveQuotaBalance;
  EL: LeaveQuotaBalance;
  shortLeave: {
    monthlyLimit: number;
    usedThisMonth: number;
    remainingThisMonth: number;
  };
  ML: {
    eligible: boolean;
    daysOnRolls: number;
    totalDays: number;
    used: number;
    balance: number;
  };
  PL: {
    eligible: boolean;
    totalDays: number;
    used: number;
    balance: number;
  };
}
export interface TaskPhoto {
  image: string;
  latitude: number | null;
  longitude: number | null;
  captured_at: string;
}
