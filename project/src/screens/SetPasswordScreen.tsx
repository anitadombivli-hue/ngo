import { useEffect, useState } from 'react';
import { api } from '../api';

interface SetPasswordScreenProps {
  onDone: () => void;
}

export function SetPasswordScreen({ onDone }: SetPasswordScreenProps) {
  const token = new URLSearchParams(window.location.search).get('token') || '';
  const [checking, setChecking] = useState(true);
  const [userName, setUserName] = useState('');
  const [invalidReason, setInvalidReason] = useState('');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!token) {
      setInvalidReason('No invite token found in this link.');
      setChecking(false);
      return;
    }
    api.auth
      .checkInvite(token)
      .then((res) => {
        setUserName(res.name);
      })
      .catch((err) => {
        setInvalidReason(err instanceof Error ? err.message : 'This invite link is invalid or expired.');
      })
      .finally(() => setChecking(false));
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');

    if (password.length < 8 || password.length > 16) {
      setFormError('Password must be between 8 and 16 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await api.auth.setPassword(token, password);
      setSuccess(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to set password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm max-w-md w-full p-8">
        <div className="mb-6 text-center">
          <div className="text-xs font-semibold uppercase tracking-wider text-orange-600 mb-1">
            Sevavardhini Platform
          </div>
          <h1 className="text-2xl font-semibold text-gray-900">Set Your Password</h1>
        </div>

        {checking ? (
          <p className="text-sm text-gray-500 text-center py-6">Verifying invite link...</p>
        ) : invalidReason ? (
          <div className="text-center space-y-4">
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {invalidReason}
            </div>
            <button
              onClick={onDone}
              className="px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-lg hover:bg-gray-800"
            >
              Back to Sign In
            </button>
          </div>
        ) : success ? (
          <div className="text-center space-y-4">
            <div className="p-3 rounded-lg bg-green-50 border border-green-200 text-green-700 text-sm">
              Password saved! Your account is ready.
            </div>
            <button
              onClick={onDone}
              className="w-full py-2.5 bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium rounded-lg"
            >
              Go to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-sm text-gray-600 text-center">
              Welcome, <strong className="text-gray-900">{userName}</strong>. Choose a password to activate your account.
            </p>

            {formError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
                {formError}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                New Password (8–16 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                maxLength={16}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Confirm Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                maxLength={16}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium rounded-lg disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Set Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}