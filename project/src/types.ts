export type Role = 'Admin' | 'Project_Manager' | 'Coordinator';

export interface User {
  user_id: number;
  user_name: string;
  email: string;
  role: Role;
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
  // New fields for Wave 2
  district?: string | null;
  partner_organisations?: string[];
  extra_details?: string | null;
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
  // New fields for Wave 2
  district?: string;
  partner_organisations?: string[];
  extra_details?: string;
}

export type TaskStatus = 'Pending' | 'In_Progress' | 'Completed';
export type TaskPriority = 'Low' | 'Medium' | 'High';

export interface Task {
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
  // New optional fields for Wave 3 (overdue tracking)
  overdue_reason?: string | null;
  overdue_remark?: string | null;
}

export interface TaskInput {
  project_id?: number;
  task_title?: string;
  task_description?: string;
  task_assigned_to?: number | null;
  task_priority?: TaskPriority;
  deadline?: string | null;
  task_status?: TaskStatus;
  overdue_reason?: string;
  overdue_remark?: string;
}

export interface TaskRemark {
  remark_id: number;
  task_id: number;
  remark: string;
  created_by?: number;
  created_by_name?: string | null;
  created_at: string | null;
}

export interface ApiError {
  message: string;
  errors?: Record<string, string> | string[];
}