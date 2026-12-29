import { useRef } from 'react';
import { Download, FolderX, ShieldCheck, Upload } from 'lucide-react';
import {
  ENTITY_LIST,
  ITEM_LIST,
  PASSIVE_LIST,
  SKILL_LIST,
  TECH_LIST,
} from '../assets/entities';
import type { SaveHealthStatus, SupportedLocale } from '../types/palstudio';

/* ── Settings, Engine Diagnostics & Backup Export/Import ────── */
export function SettingsView({
  theme,
  onToggleTheme,
  locale,
  onChangeLocale,
  onCloseSave,
  hasWorld,
  saveHealth,
  onExportBackupJson,
  onImportBackupJson,
}: {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  locale: SupportedLocale;
  onChangeLocale: (l: SupportedLocale) => void;
  onCloseSave: () => void;
  hasWorld: boolean;
  saveHealth: SaveHealthStatus | null;
  onExportBackupJson: () => void;
  onImportBackupJson: (rawJson: string) => void;
}) {
  const importInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
      <h1 className="font-display text-2xl font-bold text-blue-600 dark:text-blue-400">Settings</h1>

      <div className="rounded-xl border border-slate-200 bg-white/95 p-5 dark:border-[#232938] dark:bg-[#11151e]/95">
        <div className="flex items-center justify-between py-2">
          <div>
            <div className="text-sm font-semibold">Appearance</div>
            <div className="text-xs text-slate-500">Default Dark theme with full Light mode support</div>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="h-8 rounded-md border border-slate-300 px-3 text-xs font-semibold capitalize dark:border-[#2d3548]"
          >
            {theme} mode
          </button>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 py-3 dark:border-[#232938]">
          <div>
            <div className="text-sm font-semibold">Display Language</div>
            <div className="text-xs text-slate-500">UI interface locale code</div>
          </div>
          <select
            value={locale}
            onChange={(e) => onChangeLocale(e.target.value as SupportedLocale)}
            className="h-8 rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs uppercase dark:border-[#2d3548] dark:bg-[#171c28]"
          >
            <option value="en">en</option>
            <option value="es">es</option>
            <option value="de">de</option>
            <option value="fr">fr</option>
            <option value="ja">ja</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 py-3 dark:border-[#232938]">
          <div>
            <div className="text-sm font-semibold">World &amp; Preset Backup (.json)</div>
            <div className="text-xs text-slate-500">
              Export or restore your loaded world state, bases, and custom presets
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!hasWorld}
              onClick={onExportBackupJson}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 dark:bg-blue-500"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-[#2d3548] dark:text-slate-200 dark:hover:bg-[#1b2131]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import JSON</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const text = await file.text();
                  onImportBackupJson(text);
                }
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-[#232938]">
          <div>
            <div className="text-sm font-semibold">Close Active Save</div>
            <div className="text-xs text-slate-500">
              Unload the current world from the editor workspace without touching files on disk
            </div>
          </div>
          <button
            type="button"
            disabled={!hasWorld}
            onClick={onCloseSave}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rose-500/40 px-3 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 disabled:opacity-40"
          >
            <FolderX className="h-3.5 w-3.5" />
            <span>Close Save</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white/95 p-5 text-xs dark:border-[#232938] dark:bg-[#11151e]/95">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
            <span>Palworld v1.1 Database &amp; Python Bridge</span>
          </div>
          {saveHealth && (
            <span
              className={`font-mono text-[11px] font-semibold ${
                saveHealth.saveToolsAvailable && saveHealth.oodleAvailable
                  ? 'text-emerald-500'
                  : 'text-amber-500'
              }`}
            >
              {saveHealth.saveToolsAvailable
                ? saveHealth.oodleAvailable
                  ? `PlZ + PlM (${saveHealth.oodleProvider}) OK · Python ${saveHealth.pythonVersion ?? '3'}`
                  : `PlZ/JSON OK · PlM needs palooz (Python ${saveHealth.pythonVersion ?? '3'})`
                : `Missing palworld-save-tools (${saveHealth.installHint ?? 'pip install palworld-save-tools'})`}
            </span>
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400 sm:grid-cols-3">
          <div>entities (Pals + NPCs): {ENTITY_LIST.length}</div>
          <div>items loaded: {ITEM_LIST.length}</div>
          <div>techs (Lv. 1–80): {TECH_LIST.length}</div>
          <div>active skills: {SKILL_LIST.length}</div>
          <div>passives: {PASSIVE_LIST.length}</div>
          <div>work cap: Lv. 10</div>
        </div>
        <p className="mt-3 text-[11px] text-slate-500">
          Asset notices in <code className="font-mono">public/assets/THIRD_PARTY_NOTICES.md</code>.
        </p>
      </div>
    </div>
  );
}
