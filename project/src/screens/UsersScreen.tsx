import { useEffect, useState } from 'react';
import { api, type ManagedUser } from '../api';
import { useAuth } from '../auth';

const roleLabel = (role: ManagedUser['role']) =>
  role === 'Coordinator' ? 'Project Officer' : role === 'Project_Manager' ? 'Project Manager' : role;

export function UsersScreen() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add User Modal state
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<ManagedUser['role']>('Coordinator');
  const [submitting, setSubmitting] = useState(false);

  // Invite link modal state
  const [inviteModal, setInviteModal] = useState<{
    name: string;
    link: string;
    expiresAt: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function loadUsers() {
    setLoading(true);
    setError('');
    try {
      const res = await api.users.list();
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await api.users.create({ name: name.trim(), email: email.trim(), role });
      setShowAdd(false);
      setName('');
      setEmail('');
      setRole('Coordinator');
      setInviteModal({
        name: name.trim(),
        link: res.inviteLink,
        expiresAt: res.expiresAt,
      });
      setCopied(false);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleNewLink(u: ManagedUser) {
    setError('');
    try {
      const res = await api.users.newInvite(u.user_id);
      setInviteModal({
        name: u.name,
        link: res.inviteLink,
        expiresAt: res.expiresAt,
      });
      setCopied(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate new link');
    }
  }

  async function handleToggleStatus(u: ManagedUser) {
    setError('');
    try {
      await api.users.toggleStatus(u.user_id, !u.is_active);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  }

  async function handleCopy() {
    if (!inviteModal) return;
    await navigator.clipboard.writeText(inviteModal.link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="w-full space-y-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Users</h1>
          <p className="text-sm text-gray-600 mt-1">
            Manage team access, invite links, and account status.
          </p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium rounded-lg transition-colors"
        >
          + Add User
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-gray-500 text-sm">Loading users...</div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-gray-500 text-sm">No users found.</div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600 uppercase">
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-sm">
              {users.map((u) => {
                const isSelf = currentUser?.user_id === u.user_id;
                const status =
                  u.status === 'Inactive'
                    ? { label: 'Deactivated', cls: 'bg-red-100 text-red-700' }
                    : u.status === 'Invited'
                      ? { label: 'Pending Setup', cls: 'bg-amber-100 text-amber-800' }
                      : u.status === 'Invite expired'
                        ? { label: 'Link Expired', cls: 'bg-orange-100 text-orange-800' }
                        : { label: 'Active', cls: 'bg-green-100 text-green-700' };

                return (
                  <tr key={u.user_id} className="hover:bg-gray-50">
                    <td className="py-3 px-4 font-medium text-gray-900">
                      {u.name} {isSelf && <span className="text-xs text-gray-400">(You)</span>}
                    </td>
                    <td className="py-3 px-4 text-gray-600">{u.email}</td>
                    <td className="py-3 px-4 text-gray-700">{roleLabel(u.role)}</td>
                    <td className="py-3 px-4">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium ${status.cls}`}>
                        {status.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        onClick={() => handleNewLink(u)}
                        className="px-3 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
                      >
                        New link
                      </button>
                      <button
                        disabled={isSelf}
                        onClick={() => handleToggleStatus(u)}
                        className={`px-3 py-1 text-xs font-medium rounded-md border ${
                          isSelf
                            ? 'text-gray-400 border-gray-200 bg-gray-50 cursor-not-allowed'
                            : u.is_active
                              ? 'text-red-700 border-red-200 bg-red-50 hover:bg-red-100'
                              : 'text-green-700 border-green-200 bg-green-50 hover:bg-green-100'
                        }`}
                      >
                        {u.is_active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Add User Modal */}
      {showAdd && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-lg max-w-md w-full p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Add New User</h2>
            <form onSubmit={handleCreateUser} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  placeholder="e.g. Priya Sharma"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  placeholder="priya@sevavardhini.org"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as ManagedUser['role'])}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="Coordinator">Project Officer</option>
                  <option value="Project_Manager">Project Manager</option>
                  <option value="Admin">Admin</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-50"
                >
                  {submitting ? 'Creating...' : 'Create & Get Link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-Time Invite Link Modal */}
      {inviteModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-lg max-w-lg w-full p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-1">Invite Link Ready</h2>
            <p className="text-sm text-gray-600 mb-4">
              Share this one-time link with <strong>{inviteModal.name}</strong>. It expires on{' '}
              <strong>{new Date(inviteModal.expiresAt).toLocaleString()}</strong>.
            </p>
            <div className="flex gap-2 mb-5">
              <input
                type="text"
                readOnly
                value={inviteModal.link}
                className="flex-1 px-3 py-2 text-xs bg-gray-50 border border-gray-300 rounded-lg font-mono text-gray-700"
              />
              <button
                onClick={handleCopy}
                className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium rounded-lg whitespace-nowrap"
              >
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setInviteModal(null)}
                className="px-4 py-2 text-sm font-medium text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}