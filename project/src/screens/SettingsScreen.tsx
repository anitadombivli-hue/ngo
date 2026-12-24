import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Palette,
  Globe,
  KeyRound,
  Sun,
  Moon,
  Monitor,
  LogOut,
  Building2,
} from 'lucide-react';

type SettingsTab = 'appearance' | 'language' | 'security' | 'about';
type ThemeMode = 'light' | 'dark' | 'system';

const LANGUAGES = [
  { code: 'en', label: 'English (Global)' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'mr', label: 'मराठी (Marathi)' },
  { code: 'gu', label: 'ગુજરાતી (Gujarati)' },
  { code: 'ta', label: 'தமிழ் (Tamil)' },
  { code: 'te', label: 'తెలుగు (Telugu)' },
  { code: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
  { code: 'bn', label: 'বাংলা (Bengali)' },
  { code: 'es', label: 'Español (Spanish)' },
  { code: 'fr', label: 'Français (French)' },
  { code: 'de', label: 'Deutsch (German)' },
  { code: 'ja', label: '日本語 (Japanese)' },
  { code: 'ar', label: 'العربية (Arabic)' },
];

const NAV_ITEMS: {
  id: SettingsTab;
  label: string;
  keywords: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'appearance',
    label: 'Appearance',
    keywords: 'theme light dark mode color system',
    icon: <Palette size={17} />,
  },
  {
    id: 'language',
    label: 'Language & region',
    keywords: 'language translate hindi marathi english global',
    icon: <Globe size={17} />,
  },
  {
    id: 'security',
    label: 'Password & security',
    keywords: 'password change security sign out logout account',
    icon: <KeyRound size={17} />,
  },
  {
    id: 'about',
    label: 'About Sevavardhini',
    keywords: 'organisation org about info',
    icon: <Building2 size={17} />,
  },
];

interface SettingsScreenProps {
  onChangePassword: () => void; // hook to your existing Change Password modal
  onSignOut?: () => void; // optional: hook to your existing logout handler
}

export function SettingsScreen({ onChangePassword, onSignOut }: SettingsScreenProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [search, setSearch] = useState('');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('theme') as ThemeMode | null;
    return saved ?? 'light';
  });
  const [lang, setLang] = useState(() => localStorage.getItem('app_lang') || 'en');

  useEffect(() => {
    const root = document.documentElement;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const applyDark = theme === 'dark' || (theme === 'system' && prefersDark);

    root.classList.toggle('dark', applyDark);
    localStorage.setItem('theme', theme);
  }, [theme]);

  function handleLanguageChange(code: string) {
    setLang(code);
    localStorage.setItem('app_lang', code);

    const combo = document.querySelector<HTMLSelectElement>('.goog-te-combo');
    if (combo) {
      combo.value = code;
      combo.dispatchEvent(new Event('change'));
    } else {
      document.cookie = `googtrans=/en/${code}; path=/`;
      window.location.reload();
    }
  }

  const visibleTabs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return NAV_ITEMS;
    return NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.keywords.includes(q)
    );
  }, [search]);

  const activeMeta = NAV_ITEMS.find((i) => i.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="animate-fade-in">
      <div className="card overflow-hidden grid grid-cols-1 md:grid-cols-[260px_1fr] min-h-[520px] bg-white border border-border">
        {/* Left Column — Teams-style Settings sidebar */}
        <aside className="border-b md:border-b-0 md:border-r border-border/70 bg-cream/40 p-4 flex flex-col gap-3">
          <h1 className="text-xl font-heading font-semibold text-charcoal px-1">
            Settings
          </h1>

          {/* Find in Settings search bar */}
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find in Settings"
              className="field-input pl-8 py-1.5 text-xs bg-white"
            />
          </div>

          <nav className="space-y-0.5 mt-1">
            {visibleTabs.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer text-left ${
                    active
                      ? 'bg-white text-charcoal shadow-sm border-l-4 border-saffron'
                      : 'text-muted hover:bg-white/70 hover:text-charcoal'
                  }`}
                >
                  <span className={active ? 'text-saffron' : 'text-muted'}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
            {visibleTabs.length === 0 && (
              <p className="text-xs text-muted px-3 py-2">No matching settings.</p>
            )}
          </nav>
        </aside>

        {/* Right Column — Active Category Panel */}
        <section className="p-6 sm:p-8 bg-white">
          <h2 className="text-lg font-heading font-semibold text-charcoal pb-4 border-b border-border/70">
            {activeMeta.label}
          </h2>

          <div className="mt-5 space-y-4 max-w-2xl">
            {/* Appearance */}
            {activeTab === 'appearance' && (
              <div className="rounded-xl border border-border/80 bg-cream/25 p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-charcoal">Theme</h3>
                  <p className="text-xs text-muted mt-0.5">
                    Choose a theme that feels comfortable for your workspace.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      { id: 'light', label: 'Light', desc: 'Bright & warm', icon: <Sun size={18} /> },
                      { id: 'dark', label: 'Dark', desc: 'Easy on the eyes', icon: <Moon size={18} /> },
                      { id: 'system', label: 'Follow OS', desc: 'Match device', icon: <Monitor size={18} /> },
                    ] as const
                  ).map((opt) => {
                    const selected = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTheme(opt.id)}
                        className={`flex flex-col items-start gap-1.5 p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-saffron bg-white text-charcoal shadow-sm'
                            : 'border-border bg-white/60 text-muted hover:border-saffron/50'
                        }`}
                      >
                        <span className={selected ? 'text-saffron' : 'text-muted'}>
                          {opt.icon}
                        </span>
                        <span className="text-sm font-semibold text-charcoal">
                          {opt.label}
                        </span>
                        <span className="text-[11px] text-muted">{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Language */}
            {activeTab === 'language' && (
              <div className="rounded-xl border border-border/80 bg-cream/25 p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-charcoal">App language</h3>
                  <p className="text-xs text-muted mt-0.5">
                    Choose your preferred display language across the portal.
                  </p>
                </div>

                <div className="max-w-xs">
                  <label className="field-label">Display Language</label>
                  <select
                    value={lang}
                    onChange={(e) => handleLanguageChange(e.target.value)}
                    className="field-select bg-white"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Password & Security */}
            {activeTab === 'security' && (
              <>
                <div className="rounded-xl border border-border/80 bg-cream/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-charcoal">Password</h3>
                    <p className="text-xs text-muted mt-0.5">
                      Update your account password to keep your workspace secure.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onChangePassword}
                    className="btn-primary inline-flex items-center gap-2 shrink-0"
                  >
                    <KeyRound size={15} />
                    Change Password
                  </button>
                </div>

                {onSignOut && (
                  <div className="rounded-xl border border-border/80 bg-cream/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-semibold text-charcoal">Sign out</h3>
                      <p className="text-xs text-muted mt-0.5">
                        End your current session on this device.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="btn-secondary inline-flex items-center gap-2 shrink-0"
                    >
                      <LogOut size={15} />
                      Sign out
                    </button>
                  </div>
                )}
              </>
            )}

            {/* About */}
            {activeTab === 'about' && (
              <div className="rounded-xl border border-border/80 bg-cream/25 p-5 space-y-2">
                <h3 className="text-sm font-semibold text-charcoal">सेवावर्धिनी</h3>
                <p className="text-xs text-muted">NGO Management System</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}