import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './auth';
import { ToastProvider } from './components/Toast';
import { ConfirmHost } from './components/Confirm';
import { FullPageLoader } from './components/Feedback';
import { AppShell, type View } from './screens/AppShell';
import { LoginScreen } from './screens/LoginScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { ProjectsScreen } from './screens/ProjectsScreen';
import { ReportsScreen } from './screens/ReportsScreen';
import { TasksScreen } from './screens/TasksScreen';
import { LeaveScreen } from './screens/LeaveScreen.tsx'
import { ProgressScreen } from './screens/ProgressScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { PasswordScreen } from './screens/PasswordScreen';
import { UsersScreen } from './screens/UsersScreen.tsx';
import { SetPasswordScreen } from './screens/SetPasswordScreen.tsx';

function Workspace() {
  const { user, loading, logout } = useAuth();
  const [view, setView] = useState<View>('dashboard');

  useEffect(() => {
    setView('dashboard');
  }, [user?.user_id]);

  // Public invite link route (works even when logged out)
  if (window.location.pathname === '/set-password') {
    return (
      <SetPasswordScreen
        onDone={() => {
          window.history.replaceState({}, '', '/');
          window.location.reload();
        }}
      />
    );
  }

  if (loading) return <FullPageLoader label="Restoring your session..." />;
  if (!user) return <LoginScreen />;

  const activeView: View =
    user.role === 'Coordinator' && (view === 'progress' || view === 'reports' || view === 'users')
      ? 'dashboard'
      : user.role !== 'Admin' && view === 'users'
        ? 'dashboard'
        : view;

  return (
    <AppShell view={activeView} onView={setView}>
      {activeView === 'dashboard' && <DashboardScreen onView={setView} />}
      {activeView === 'projects' && <ProjectsScreen />}
      {activeView === 'tasks' && <TasksScreen />}
      {activeView === 'leave' && <LeaveScreen />}
      {activeView === 'progress' && <ProgressScreen />}
      {activeView === 'reports' && <ReportsScreen />}
      {activeView === 'users' && <UsersScreen />}
      {activeView === 'settings' && (
        <SettingsScreen
          onChangePassword={() => setView('password')}
          onSignOut={logout}
        />
      )}
      {activeView === 'password' && <PasswordScreen />}
    </AppShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Workspace />
        <ConfirmHost />
      </AuthProvider>
    </ToastProvider>
  );
}
