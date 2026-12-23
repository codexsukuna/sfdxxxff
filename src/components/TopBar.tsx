import React from 'react';
import { Shift } from '../types';

interface TopBarProps {
  shift: Shift;
  clockText: string;
  isBusy: boolean;
  autoRun: boolean;
  weekNumber: number;
  dayOfWeek: number;
  onToggleAutoRun: () => void;
  onStartMeeting: () => void;
  onSwitchShift: () => void;
  onOpenSettings: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  shift,
  clockText,
  isBusy,
  autoRun,
  weekNumber,
  dayOfWeek,
  onToggleAutoRun,
  onStartMeeting,
  onSwitchShift,
  onOpenSettings,
}) => {
  const isDay = shift === 'day';

  return (
    <header className="h-[46px] w-full shrink-0 bg-[#141b26] border-b border-slate-800 px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-3">
      {/* Left: Company name, shift label, week/day tag, live clock */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-sm sm:text-[15px] font-bold tracking-tight text-slate-100 whitespace-nowrap truncate">
          Sukuna Software Company
        </span>
        <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
          ·
        </span>
        <span
          className={`text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 px-2 py-0.5 rounded-md ${
            isDay
              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
          }`}
        >
          {isDay ? 'Din Shift' : 'Raat Shift'}
        </span>
        <span
          className="text-[11px] font-mono tabular-nums text-indigo-300 bg-indigo-500/15 border border-indigo-500/30 px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0 hidden lg:inline"
          aria-label="Week and Day"
        >
          W{weekNumber} · D{dayOfWeek}/7
        </span>
        <span
          className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0 hidden xl:inline"
          aria-label="Current time"
        >
          {clockText}
        </span>
      </div>

      {/* Right: Office controls including direct Meeting button requested by user */}
      <nav className="flex items-center gap-1.5 sm:gap-2 shrink-0" aria-label="Office controls">
        <button
          type="button"
          onClick={onToggleAutoRun}
          className={`h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
            autoRun
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
          }`}
        >
          {autoRun ? 'Auto ON · Roko' : 'Kaam Chalao'}
        </button>
        <button
          type="button"
          onClick={onStartMeeting}
          disabled={isBusy}
          className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-indigo-600/90 hover:bg-indigo-500 disabled:opacity-50 text-white border border-indigo-400/50 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
        >
          Meeting
        </button>
        <button
          type="button"
          onClick={onSwitchShift}
          disabled={isBusy}
          className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 border border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
        >
          Shift Badlo
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
        >
          Settings
        </button>
      </nav>
    </header>
  );
};
