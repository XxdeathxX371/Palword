import { AlertTriangle, Check, Sparkles } from 'lucide-react';
import { EFFIGY_DEFS } from '../../data/palworldData';
import type { PlayerProfile } from '../../types/palstudio';

interface EffigiesTabProps {
  player: PlayerProfile;
  predatesEffigyTypes: boolean;
  onUpdatePlayer: (next: PlayerProfile) => void;
  onNotify: (msg: string) => void;
}

export function EffigiesTab({
  player,
  predatesEffigyTypes,
  onUpdatePlayer,
  onNotify,
}: EffigiesTabProps) {
  function setEffigy(id: string, value: number) {
    onUpdatePlayer({
      ...player,
      effigies: { ...player.effigies, [id]: Math.max(0, Math.min(20, value)) },
    });
  }

  function maxAll() {
    const next: Record<string, number> = {};
    for (const def of EFFIGY_DEFS) next[def.id] = def.max;
    onUpdatePlayer({ ...player, effigies: next });
    onNotify('All 13 effigy ranks maxed to 20/20.');
  }

  return (
    <div className="space-y-4">
      {predatesEffigyTypes && (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>This save predates effigy types — counts are unavailable.</span>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {EFFIGY_DEFS.map((eff) => {
          const val = player.effigies[eff.id] ?? 0;
          return (
            <div
              key={eff.id}
              className="rounded-xl border border-slate-200 bg-white/95 p-4 dark:border-[#232938] dark:bg-[#11151e]/95"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] tabular-nums text-blue-600 dark:text-blue-400">
                    {eff.index}
                  </span>{' '}
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    {eff.name}
                  </span>
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  Rank {val} / {eff.max}
                </span>
              </div>

              <div className="mt-3 flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={eff.max}
                  value={val}
                  onChange={(e) => setEffigy(eff.id, Number(e.target.value))}
                  className="studio-slider flex-1 bg-slate-200 dark:bg-[#1f2536]"
                />
                <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                  {val}/{eff.max}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 dark:border-[#232938] dark:bg-[#11151e]/95">
        <button
          type="button"
          onClick={() => onNotify(`Applied effigy upgrades for ${player.name}.`)}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-600 px-4 text-xs font-semibold uppercase tracking-wide text-white hover:bg-blue-500 dark:bg-blue-500 dark:hover:bg-blue-400"
        >
          <Check className="h-3.5 w-3.5" />
          <span>Apply Effigies</span>
        </button>

        <button
          type="button"
          onClick={maxAll}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-4 text-xs font-semibold uppercase tracking-wide text-slate-800 hover:bg-slate-100 dark:border-[#2c3448] dark:bg-[#171c28] dark:text-slate-200 dark:hover:bg-[#1f2636]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Max All</span>
        </button>
      </div>
    </div>
  );
}
