import React, { useState } from 'react';
import { Eye, EyeOff, Lock, AlertTriangle } from 'lucide-react';
import { DEFAULT_REPO_NAME } from '../office/rules';

interface ConnectScreenProps {
  initialToken: string;
  initialRepo: string;
  initialIsPublic: boolean;
  onConnect: (token: string, repoName: string, isPublic: boolean) => Promise<void>;
  onSkipOffline: () => void;
}

export const ConnectScreen: React.FC<ConnectScreenProps> = ({
  initialToken,
  initialRepo,
  initialIsPublic,
  onConnect,
  onSkipOffline,
}) => {
  const [token, setToken] = useState(initialToken);
  const [repoName, setRepoName] = useState(initialRepo || DEFAULT_REPO_NAME);
  const [isPublic, setIsPublic] = useState(initialIsPublic);
  const [showToken, setShowToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanToken = token.trim();
    const cleanRepo = repoName.trim() || DEFAULT_REPO_NAME;

    if (!cleanToken) {
      setError('Pehle GitHub token paste karo (classic token: repo + codespace permission).');
      return;
    }

    setBusy(true);
    try {
      await onConnect(cleanToken, cleanRepo, isPublic);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GitHub connect nahi ho paya.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="h-screen w-screen bg-[#11161d] flex items-center justify-center p-3 overflow-hidden">
      <div className="w-full max-w-[460px] bg-[#18212f] border border-slate-700/80 rounded-2xl p-5 shadow-2xl">
        {/* Compact logo + title header */}
        <div className="flex items-center gap-3 mb-3">
          <img
            src="./icon.svg"
            alt="Sukuna Software Company logo"
            className="w-11 h-11 rounded-xl shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-slate-50 leading-tight truncate">
              Sukuna Software Company
            </h1>
            <p className="text-xs text-slate-400 leading-snug mt-0.5">
              Token daalte hi repo, Codespace (reuse/create) aur saare agents ka continuous kaam khud chalu ho jayega.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          {/* GitHub Token Input */}
          <div>
            <label
              htmlFor="connect-token"
              className="block text-xs font-semibold text-slate-300 mb-1"
            >
              GitHub Token
            </label>
            <div className="relative">
              <input
                id="connect-token"
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_... ya github_pat_..."
                autoComplete="off"
                spellCheck={false}
                className="w-full h-10 rounded-lg bg-[#0f1622] border border-slate-700 px-3 pr-10 text-sm text-slate-100 placeholder:text-slate-500 font-mono"
              />
              <button
                type="button"
                aria-label={showToken ? 'Hide GitHub token' : 'Show GitHub token'}
                onClick={() => setShowToken((prev) => !prev)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/80"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Repo Name + Visibility Row (compact for landscape phones) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
            <div>
              <label
                htmlFor="connect-repo"
                className="block text-xs font-semibold text-slate-300 mb-1"
              >
                Repo Naam
              </label>
              <input
                id="connect-repo"
                type="text"
                value={repoName}
                onChange={(e) => setRepoName(e.target.value)}
                placeholder={DEFAULT_REPO_NAME}
                spellCheck={false}
                className="w-full h-10 rounded-lg bg-[#0f1622] border border-slate-700 px-3 text-sm text-slate-100 placeholder:text-slate-500 font-mono"
              />
            </div>

            <label className="flex items-center gap-2 h-10 px-3 rounded-lg bg-[#0f1622] border border-slate-700 text-xs text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="w-4 h-4 accent-amber-500 rounded"
              />
              <span className="truncate">Public repo banao</span>
            </label>
          </div>

          {/* Security notice or Public Warning */}
          {isPublic ? (
            <div className="flex items-start gap-2 rounded-lg bg-amber-950/50 border border-amber-700/70 px-2.5 py-1.5 text-[11px] text-amber-200 leading-snug">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
              <span>Public repo mein state.json sabko dikhega. Token aur API key kabhi save nahi honge.</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Lock className="w-3.5 h-3.5 shrink-0 text-slate-500" />
              <span>Token sirf is phone mein rahega — repo, ZIP ya log mein kabhi nahi jayega.</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg bg-red-950/60 border border-red-700/80 px-3 py-2 text-xs text-red-200 leading-snug"
            >
              {error}
            </div>
          )}

          {/* Single Dominant Primary CTA */}
          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold text-sm tracking-tight transition-colors whitespace-nowrap"
          >
            {busy ? 'Connecting...' : 'Connect Karo · Office Kholo'}
          </button>

          <div className="flex items-center justify-between pt-0.5">
            <span className="text-[11px] text-slate-500">
              Classic token: repo + codespace
            </span>
            <button
              type="button"
              onClick={onSkipOffline}
              className="text-[11px] font-semibold text-slate-300 hover:text-amber-400 transition-colors underline underline-offset-2 whitespace-nowrap"
            >
              Bina token office dekho
            </button>
          </div>
        </form>
      </div>
    </main>
  );
};
