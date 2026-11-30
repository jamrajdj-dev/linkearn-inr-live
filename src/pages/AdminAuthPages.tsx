import React, { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AppLink, useRouter } from '../lib/router';
import { useAuth } from '../lib/authContext';
import { BrandLogo } from '../components/BrandLogo';
import { MotionCard } from '../components/PageMotion';
import { useToast } from '../components/ToastProvider';

export function AdminSetupPage() {
  const { navigate } = useRouter();
  const { settings } = useAuth();
  const { pushToast } = useToast();

  const [checking, setChecking] = useState(true);
  const [setupLocked, setSetupLocked] = useState(false);
  const [requiresToken, setRequiresToken] = useState(false);

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    fetch('/api/admin/setup/status')
      .then((r) => r.json())
      .then((data) => {
        setSetupLocked(Boolean(data.setupLocked));
        setRequiresToken(Boolean(data.requiresSetupToken));
      })
      .catch(() => {
        setErrorMsg('Unable to check administrator setup status.');
      })
      .finally(() => setChecking(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          username,
          email,
          password,
          confirmPassword,
          setupToken: requiresToken ? setupToken : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Setup failed.');
        return;
      }
      pushToast('Super Admin account created and setup locked. Sign in on the Login page.', 'success');
      navigate('/login');
    } catch {
      setErrorMsg('Network error during setup.');
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0914] text-sm text-slate-500 dark:text-[#8b849b]">
        Checking administrator initialization status...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[radial-gradient(ellipse_at_top,#1f1646_0%,#0b0914_65%)] px-4 py-12">
      <MotionCard highlight className="max-w-md w-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-7 space-y-6 shadow-xl shadow-slate-200/60 dark:shadow-black/50">
        <div className="flex items-center gap-3">
          <BrandLogo
            logoUrl={settings.logoUrl}
            siteName={settings.siteName || 'LinkEarn'}
            sizeClass="w-10 h-10"
            roundedClass="rounded-xl"
            variant="admin"
          />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff]">
              Super Admin One-Time Setup
            </h1>
            <p className="text-xs text-slate-500 dark:text-[#8b849b]">
              Initialize your isolated Super Admin username, email, and password.
            </p>
          </div>
        </div>

        {setupLocked ? (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-amber-50 dark:bg-[#f1c40f]/15 border border-amber-200 dark:border-[#f1c40f]/40 text-sm text-amber-900 dark:text-[#f1c40f] flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <span>
                Administrator setup has already been completed and is permanently locked. Sign in through the common Login page, or update server environment variables (<span className="font-mono">ADMIN_USERNAME</span>, <span className="font-mono">ADMIN_EMAIL</span>, <span className="font-mono">ADMIN_PASSWORD</span>) to reconfigure credentials securely.
              </span>
            </div>
            <AppLink
              href="/login"
              className="w-full inline-flex items-center justify-center h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-sm font-semibold"
            >
              Proceed to Login
            </AppLink>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {requiresToken && (
              <div>
                <label htmlFor="setup-token" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1.5">
                  Server Setup Token
                </label>
                <input
                  id="setup-token"
                  type="password"
                  required
                  value={setupToken}
                  onChange={(e) => setSetupToken(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm font-mono text-slate-900 dark:text-[#f5f7ff]"
                />
              </div>
            )}

            <div>
              <label htmlFor="setup-name" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1.5">
                Admin Full Name
              </label>
              <input
                id="setup-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Platform Owner"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
              />
            </div>

            <div>
              <label htmlFor="setup-username" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1.5">
                Admin Username
              </label>
              <input
                id="setup-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''))}
                placeholder="superadmin"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm font-mono text-slate-900 dark:text-[#f5f7ff]"
              />
            </div>

            <div>
              <label htmlFor="setup-email" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1.5">
                Admin Email
              </label>
              <input
                id="setup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@yourdomain.com"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
              />
            </div>

            <div>
              <label htmlFor="setup-pass" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1.5">
                Admin Password (10+ chars, upper, lower, number)
              </label>
              <input
                id="setup-pass"
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
              />
            </div>

            <div>
              <label htmlFor="setup-confirm" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1.5">
                Confirm Admin Password
              </label>
              <input
                id="setup-confirm"
                type="password"
                required
                minLength={10}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
              />
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-[#dc2626] dark:text-[#e74c3c]">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="le-btn-shine w-full h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold"
            >
              {submitting ? 'Initializing Super Admin...' : 'Create Admin & Lock Setup'}
            </button>

            <div className="pt-2 text-center">
              <AppLink href="/login" className="text-xs text-slate-500 dark:text-[#8b849b] hover:underline">
                Already configured? Sign in on the Login page
              </AppLink>
            </div>
          </form>
        )}
      </MotionCard>
    </div>
  );
}
