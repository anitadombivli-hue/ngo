import type {
  User,
  Project,
  ProjectInput,
  Task,
  TaskInput,
  Coordinator,
  TaskRemark,
  LeaveRequest,
  LeaveInput,
  LeaveBalances,
  LeaveStatus,
  ApiError,
} from './types';

export const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ||
  'https://sevavardhini-backend.onrender.com';

const USE_MOCK = true; // Flip to false once the backend finishes the registration endpoints

export interface ManagedUser {
  user_id: number;
  name: string;
  email: string;
  role: 'Admin' | 'Project Manager' | 'Coordinator';
  is_active: boolean;
  has_password: boolean; // false => Pending Setup
}

export interface InviteResponse {
  success: boolean;
  inviteLink: string;
  expiresAt: string;
  user?: ManagedUser;
}

// Temporary in-memory mock store for local testing
let mockUsers: ManagedUser[] = [
  { user_id: 1, name: 'Simran', email: 'simran@sevavardhini.org', role: 'Admin', is_active: true, has_password: true },
  { user_id: 2, name: 'Angela', email: 'angela@sevavardhini.org', role: 'Project Manager', is_active: true, has_password: true },
  { user_id: 3, name: 'Yash', email: 'yash@sevavardhini.org', role: 'Project Manager', is_active: true, has_password: true },
  { user_id: 4, name: 'Aarin', email: 'aarin@sevavardhini.org', role: 'Coordinator', is_active: true, has_password: false },
];

const TOKEN_KEY = 'ngo_token';
const USER_KEY = 'ngo_user';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function saveUser(user: User): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function getStoredUser(): User | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export class ApiRequestError extends Error {
  status: number;
  errors?: Record<string, string> | string[];
  constructor(message: string, status: number, errors?: Record<string, string> | string[]) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.errors = errors;
  }
}

let onUnauthorized: (() => void) | null = null;
export function setOnUnauthorized(fn: () => void): void {
  onUnauthorized = fn;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  // When true, do not send Authorization header (used by login).
  noAuth?: boolean;
  // When true, a 401 is not treated as session-expiry (used by /auth/me restore).
  tolerate401?: boolean;
  query?: Record<string, string | number | undefined>;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, noAuth = false, tolerate401 = false, query } = opts;

  let url = `${API_URL}${path}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        params.append(k, String(v));
      }
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!noAuth) {
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiRequestError('Cannot reach the server, please try again', 0);
  }

  let data: Record<string, unknown> | null = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // non-JSON body
    }
  }

  if (!res.ok) {
    const message =
      (data && (data.message as string)) ||
      (res.status === 403
        ? 'You do not have permission'
        : res.status === 429
          ? 'Too many login attempts, please wait 15 minutes'
          : `Request failed (${res.status})`);
    const errors = data ? (data.errors as Record<string, string> | string[] | undefined) : undefined;

    if (res.status === 401 && !tolerate401 && onUnauthorized) {
      clearToken();
      onUnauthorized();
    }

    throw new ApiRequestError(message, res.status, errors);
  }

  return (data ?? {}) as T;
}

// ---------- Auth ----------

interface LoginResponse {
  success: boolean;
  message: string;
  token: string;
  user: User;
}

interface MeResponse {
  success: boolean;
  user: User;
}

interface MessageResponse {
  success: boolean;
  message: string;
}

export const api = {
  auth: {
    login(email: string, password: string): Promise<LoginResponse> {
      return request<LoginResponse>('/api/auth/login', {
        method: 'POST',
        body: { email, password },
        noAuth: true,
      });
    },
    me(): Promise<MeResponse> {
      return request<MeResponse>('/api/auth/me', { tolerate401: true });
    },
    changePassword(current_password: string, new_password: string): Promise<MessageResponse> {
      return request<MessageResponse>('/api/auth/change-password', {
        method: 'PATCH',
        body: { current_password, new_password },
      });
    },
   checkInvite(token: string): Promise<{ success: boolean; name: string; email: string }> {
  if (USE_MOCK) {
    if (token === 'expired') {
      return Promise.reject(new ApiRequestError('This invite link has expired or already been used.', 400));
    }
    const raw = localStorage.getItem('mockInvites');
    const invites: Record<string, { name: string; email: string }> = raw ? JSON.parse(raw) : {};
    const match = invites[token];
    if (match) {
      return Promise.resolve({ success: true, name: match.name, email: match.email });
    }
    return Promise.reject(new ApiRequestError('This invite link is invalid or expired.', 400));
  }
  return request(`/api/auth/invite/${encodeURIComponent(token)}`, { noAuth: true });
},
    setPassword(token: string, password: string): Promise<MessageResponse> {
      if (USE_MOCK) {
        return Promise.resolve({ success: true, message: 'Password set successfully. You can now sign in.' });
      }
      return request<MessageResponse>('/api/auth/set-password', {
        method: 'POST',
        body: { token, password },
        noAuth: true,
      });
    },
  },

  users: {
    list(): Promise<{ success: boolean; users: ManagedUser[] }> {
      if (USE_MOCK) {
        return Promise.resolve({ success: true, users: [...mockUsers] });
      }
      return request('/api/users');
    },
    create(payload: {
      name: string;
      email: string;
      role: 'Admin' | 'Project Manager' | 'Coordinator';
    }): Promise<InviteResponse> {
      if (USE_MOCK) {
        const newUser: ManagedUser = {
          user_id: Date.now(),
          name: payload.name,
          email: payload.email,
          role: payload.role,
          is_active: true,
          has_password: false,
        };
        mockUsers = [newUser, ...mockUsers];

        const token = `mock-${newUser.user_id}`;
        const raw = localStorage.getItem('mockInvites');
        const invites = raw ? JSON.parse(raw) : {};
        invites[token] = { name: newUser.name, email: newUser.email };
        localStorage.setItem('mockInvites', JSON.stringify(invites));

        const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
        return Promise.resolve({
          success: true,
          user: newUser,
          inviteLink: `${window.location.origin}/set-password?token=${token}`,
          expiresAt,
        });
      }
      return request<InviteResponse>('/api/users', { method: 'POST', body: payload });
    },
    newInvite(userId: number | string): Promise<InviteResponse> {
      if (USE_MOCK) {
        const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
        return Promise.resolve({
          success: true,
          inviteLink: `${window.location.origin}/set-password?token=mock-${userId}-${Date.now()}`,
          expiresAt,
        });
      }
      return request<InviteResponse>(`/api/users/${userId}/invite`, { method: 'POST' });
    },
    toggleStatus(userId: number | string, is_active: boolean): Promise<{ success: boolean; user?: ManagedUser }> {
      if (USE_MOCK) {
        mockUsers = mockUsers.map((u) => (u.user_id === userId ? { ...u, is_active } : u));
        return Promise.resolve({ success: true });
      }
      return request(`/api/users/${userId}/status`, {
        method: 'PATCH',
        body: { is_active },
      });
    },
  },

  projects: {
    list(params?: { status?: string; q?: string; partner?: string }): Promise<{ success: boolean; projects: Project[] }> {
      return request('/api/projects', { query: params });
    },
    get(id: number | string): Promise<{ success: boolean; project: Project }> {
      return request(`/api/projects/${id}`);
    },
    managers(): Promise<{ success: boolean; managers: Coordinator[] }> {
      return request('/api/projects/managers');
    },
    coordinators(): Promise<{ success: boolean; coordinators: Coordinator[] }> {
      return request('/api/projects/coordinators');
    },
    create(input: ProjectInput): Promise<{ success: boolean; project: Project }> {
      return request('/api/projects', { method: 'POST', body: input });
    },
    update(id: number | string, input: ProjectInput): Promise<{ success: boolean; project: Project }> {
      return request(`/api/projects/${id}`, { method: 'PATCH', body: input });
    },
    remove(id: number | string): Promise<MessageResponse> {
      return request(`/api/projects/${id}`, { method: 'DELETE' });
    },
    archived(): Promise<{ success: boolean; projects: Project[] }> {
      return request('/api/projects/archived');
    },
    restore(id: number | string): Promise<MessageResponse> {
      return request(`/api/projects/${id}/restore`, { method: 'POST' });
    },
  },

  tasks: {
    list(params?: {
      project_id?: number;
      status?: string;
      priority?: string;
      assigned_to?: number;
      q?: string;
    }): Promise<{ success: boolean; tasks: Task[] }> {
      return request('/api/tasks', { query: params as Record<string, string | number | undefined> });
    },
    get(id: number | string): Promise<{ success: boolean; task: Task }> {
      return request(`/api/tasks/${id}`);
    },
    projectCoordinators(projectId: number | string): Promise<{ success: boolean; coordinators: Coordinator[] }> {
      return request(`/api/tasks/project/${projectId}/coordinators`);
    },
    create(input: TaskInput): Promise<{ success: boolean; task: Task }> {
      return request('/api/tasks', { method: 'POST', body: input });
    },
    update(id: number | string, input: TaskInput): Promise<{ success: boolean; task: Task }> {
      return request(`/api/tasks/${id}`, { method: 'PATCH', body: input });
    },
    updateStatus(
      id: number | string,
      task_status: string,
      extra?: { overdue_reason?: string; overdue_remark?: string },
    ): Promise<{ success: boolean; task: Task }> {
      return request(`/api/tasks/${id}/status`, {
        method: 'PATCH',
        body: { task_status, ...(extra ?? {}) },
      });
    },
    remove(id: number | string): Promise<MessageResponse> {
      return request(`/api/tasks/${id}`, { method: 'DELETE' });
    },
    remarks(id: number | string): Promise<{ success: boolean; remarks: TaskRemark[] }> {
      return request(`/api/tasks/${id}/remarks`);
    },
    addRemark(id: number | string, remark: string): Promise<{ success: boolean; remark?: TaskRemark }> {
      return request(`/api/tasks/${id}/remarks`, { method: 'POST', body: { remark } });
    },
  },

  leaves: {
    list(params?: { status?: LeaveStatus }): Promise<{ success: boolean; leaves: LeaveRequest[] }> {
      return request('/api/leaves', { query: params });
    },
    balances(): Promise<{ success: boolean; balances: LeaveBalances }> {
      return request('/api/leaves/balances');
    },
    apply(input: LeaveInput): Promise<{ success: boolean; leave: LeaveRequest }> {
      return request('/api/leaves', { method: 'POST', body: input });
    },
    updateStatus(
      id: number | string,
      status: 'Approved' | 'Rejected',
    ): Promise<{ success: boolean; leave: LeaveRequest }> {
      return request(`/api/leaves/${id}/status`, { method: 'PATCH', body: { status } });
    },
    cancel(id: number | string): Promise<MessageResponse> {
      return request(`/api/leaves/${id}`, { method: 'DELETE' });
    },
  },
};

export type { ApiError };