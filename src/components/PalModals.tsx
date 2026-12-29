import { useMemo, useState } from 'react';
import {
  Eraser,
  Heart,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  BADGE_ICONS,
  ENTITY_LIST,
  getEntityMeta,
  SKILL_LIST,
  SKILL_MAP,
} from '../assets/entities';
import {
  BULK_GRANT_ACTIONS,
  getEntitiesForGrantCategory,
  resolvePassivesWithLucky,
} from '../data/palworldData';
import type {
  ActiveSkillPreset,
  BulkEditOptions,
  BulkGrantCategory,
  BulkGrantOptions,
  PalElement,
  PalInstance,
  PassivePreset,
} from '../types/palstudio';
import { ActiveSkillPresetControl, PassivePresetControl } from './PresetControls';
import { ElementIcon, EntitySprite } from './Sprites';

/* ── 1. Add a new Pal to your Palbox ─────────────────────────── */
interface AddPalModalProps {
  open: boolean;
  targetSlot: number | null;
  onClose: () => void;
  onSave: (entityId: string, nickname: string, slotIndex: number | null) => void;
}

export function AddPalModal({ open, targetSlot, onClose, onSave }: AddPalModalProps) {
  const [search, setSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('LeafMomonga');
  const [nickname, setNickname] = useState('');
  const [showAllMatches, setShowAllMatches] = useState(false);

  const allMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ENTITY_LIST.filter((e) => {
      if (!q) return true;
      return `${e.name} ${e.id} ${e.paldeckId}`.toLowerCase().includes(q);
    });
  }, [search]);
  const matches = useMemo(
    () => (search.trim() || showAllMatches ? allMatches : allMatches.slice(0, 150)),
    [allMatches, search, showAllMatches],
  );

  if (!open) return null;
  const selected = getEntityMeta(selectedId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add a new Pal to your Palbox"
        className="animate-modal-in relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#2a3040] dark:bg-[#11141c]"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Add a new Pal to your Palbox
            </h2>
            {targetSlot !== null && (
              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                Target slot #{targetSlot + 1}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 text-slate-500 hover:bg-slate-100 dark:border-[#343b4f] dark:text-slate-300 dark:hover:bg-[#1c2130]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Searchable dropdown with thumbnails, #ID, internal name & element icons */}
        <div className="relative mt-4">
          <button
            type="button"
            onClick={() => setDropdownOpen((o) => !o)}
            className="flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 text-left text-sm dark:border-[#2e3548] dark:bg-[#171b26]"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <EntitySprite entityId={selected.id} sizeClass="w-7 h-7" />
              <span className="truncate font-medium text-slate-900 dark:text-white">
                {selected.name}
              </span>
              <span className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {selected.id}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {selected.elements.map((el) => (
                <ElementIcon key={el} element={el} sizeClass="w-3.5 h-3.5" />
              ))}
            </span>
          </button>

          {dropdownOpen && (
            <div className="mt-1.5 rounded-lg border border-slate-300 bg-white p-2 shadow-2xl dark:border-[#2e3548] dark:bg-[#141822]">
              <input
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Pal, variant, or NPC…"
                className="mb-2 h-8 w-full rounded border border-purple-500/60 bg-slate-50 px-2.5 text-xs text-slate-900 focus:outline-none dark:bg-[#0d1017] dark:text-white"
              />
              <div className="max-h-60 space-y-1 overflow-y-auto">
                {matches.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(entry.id);
                      setDropdownOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                      entry.id === selectedId
                        ? 'bg-purple-500/20'
                        : 'hover:bg-slate-100 dark:hover:bg-[#1e2433]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="w-8 shrink-0 font-mono text-[10px] tabular-nums text-slate-400">
                        {entry.paldeckId}
                      </span>
                      <EntitySprite entityId={entry.id} sizeClass="w-7 h-7" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {entry.name}
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {entry.id}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {entry.elements.map((el) => (
                        <ElementIcon key={el} element={el} sizeClass="w-4 h-4" />
                      ))}
                    </div>
                  </button>
                ))}
                {!search.trim() && !showAllMatches && allMatches.length > matches.length && (
                  <button
                    type="button"
                    onClick={() => setShowAllMatches(true)}
                    className="mt-1 w-full rounded-md border border-dashed border-slate-300 py-1.5 text-center text-[11px] font-semibold text-blue-600 hover:bg-slate-50 dark:border-[#2e3548] dark:text-blue-400 dark:hover:bg-[#1e2433]"
                  >
                    Show all {allMatches.length} Pals &amp; NPCs
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Nickname
          </span>
          <input
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder={selected.name}
            className="h-9 w-full rounded-md border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-purple-500 focus:outline-none dark:border-[#2e3548] dark:bg-[#171b26] dark:text-white"
          />
        </label>

        <div className="mt-5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onSave(selectedId, nickname.trim() || selected.name, targetSlot);
              setNickname('');
              onClose();
            }}
            title="Save"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-500 dark:bg-blue-500"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Cancel"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-3 text-xs text-slate-600 hover:bg-slate-100 dark:border-[#2e3548] dark:text-slate-300 dark:hover:bg-[#1c2231]"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 2. Add all Pals to Palbox (Quick Toggles, Split Presets & Grant Actions) ─ */
interface BulkAddPalsModalProps {
  open: boolean;
  availableSlots: number;
  passivePresets: PassivePreset[];
  activePresets: ActiveSkillPreset[];
  onUpsertPassivePreset: (preset: PassivePreset) => void;
  onDeletePassivePreset: (id: string) => void;
  onResetPassivePresets: () => void;
  onUpsertActivePreset: (preset: ActiveSkillPreset) => void;
  onDeleteActivePreset: (id: string) => void;
  onResetActivePresets: () => void;
  onClose: () => void;
  onGrant: (category: BulkGrantCategory, options: BulkGrantOptions) => void;
  onExpandPalbox: () => void;
}

export function BulkAddPalsModal({
  open,
  availableSlots,
  passivePresets,
  activePresets,
  onUpsertPassivePreset,
  onDeletePassivePreset,
  onResetPassivePresets,
  onUpsertActivePreset,
  onDeleteActivePreset,
  onResetActivePresets,
  onClose,
  onGrant,
  onExpandPalbox,
}: BulkAddPalsModalProps) {
  const [awakened, setAwakened] = useState(false);
  const [forceAlpha, setForceAlpha] = useState(false);
  const [lucky, setLucky] = useState(false);
  const [includeLuckyPassive, setIncludeLuckyPassive] = useState(false);
  const [maxLevel, setMaxLevel] = useState(false);
  const [maxBond, setMaxBond] = useState(false);
  const [maxWork, setMaxWork] = useState(false);
  const [passivePresetId, setPassivePresetId] = useState<string | null>(null);
  const [activeSkillPresetId, setActiveSkillPresetId] = useState<string | null>(null);

  const grantCounts = useMemo(
    () =>
      BULK_GRANT_ACTIONS.map((action) => ({
        ...action,
        count: getEntitiesForGrantCategory(action.id).length,
      })),
    [],
  );

  if (!open) return null;

  const effectivePassivePresetId =
    passivePresetId && passivePresets.some((p) => p.id === passivePresetId)
      ? passivePresetId
      : null;
  const effectiveActivePresetId =
    activeSkillPresetId && activePresets.some((p) => p.id === activeSkillPresetId)
      ? activeSkillPresetId
      : null;

  const { passives: resolvedPassives, replacedPassiveName } = resolvePassivesWithLucky(
    effectivePassivePresetId,
    lucky && includeLuckyPassive,
    passivePresets,
  );
  const selectedActivePreset = activePresets.find(
    (a) => a.id === effectiveActivePresetId,
  );

  const anyOverCapacity = grantCounts.some((g) => g.count > availableSlots);

  function buildOptions(): BulkGrantOptions {
    return {
      awakened,
      forceAlpha,
      lucky,
      includeLuckyPassive: lucky && includeLuckyPassive,
      maxLevel,
      maxBond,
      maxWork,
      passivePresetId: effectivePassivePresetId,
      activeSkillPresetId: effectiveActivePresetId,
    };
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add all Pals to Palbox"
        className="animate-modal-in relative z-10 max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#2a3040] dark:bg-[#11141c]"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Add all Pals to Palbox
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              You currently have{' '}
              <span className="font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                {availableSlots}
              </span>{' '}
              available slots in your pal box.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 text-slate-500 hover:bg-slate-100 dark:border-[#343b4f] dark:text-slate-300 dark:hover:bg-[#1c2130]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Row 1: Quick Toggles & Split Presets */}
        <div className="mt-5 grid gap-5 lg:grid-cols-[0.95fr_1.35fr]">
          {/* Quick Toggles */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#232938] dark:bg-[#151924]">
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
              Quick Toggles
            </h3>

            <div className="space-y-2.5">
              {/* Awakened */}
              <button
                type="button"
                role="switch"
                aria-checked={awakened}
                onClick={() => setAwakened((v) => !v)}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                  awakened
                    ? 'border-fuchsia-500/60 bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-[#262d3f] dark:bg-[#11151e] dark:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Awakened</span>
                </span>
                <span
                  className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                    awakened ? 'bg-fuchsia-600' : 'bg-slate-300 dark:bg-[#2a3142]'
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      awakened ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>

              {/* Force Alpha */}
              <button
                type="button"
                role="switch"
                aria-checked={forceAlpha}
                onClick={() => setForceAlpha((v) => !v)}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                  forceAlpha
                    ? 'border-rose-500/60 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-[#262d3f] dark:bg-[#11151e] dark:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2">
                  <img src={BADGE_ICONS.alpha} alt="" className="h-3.5 w-3.5 object-contain" />
                  <span>Force Alpha</span>
                </span>
                <span
                  className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                    forceAlpha ? 'bg-rose-600' : 'bg-slate-300 dark:bg-[#2a3142]'
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      forceAlpha ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>

              {/* Lucky + Conditional Nested Lucky Passive */}
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-2 dark:border-[#262d3f] dark:bg-[#11151e]">
                <button
                  type="button"
                  role="switch"
                  aria-checked={lucky}
                  onClick={() =>
                    setLucky((prev) => {
                      const next = !prev;
                      if (!next) setIncludeLuckyPassive(false);
                      return next;
                    })
                  }
                  className="flex w-full items-center justify-between rounded px-1 py-1 text-left text-xs font-medium text-slate-800 dark:text-slate-100"
                >
                  <span className="flex items-center gap-2">
                    <img src={BADGE_ICONS.lucky} alt="" className="h-3.5 w-3.5 object-contain" />
                    <span>Lucky</span>
                  </span>
                  <span
                    className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      lucky ? 'bg-amber-500' : 'bg-slate-300 dark:bg-[#2a3142]'
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        lucky ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>

                {lucky && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={includeLuckyPassive}
                    onClick={() => setIncludeLuckyPassive((v) => !v)}
                    className={`flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                      includeLuckyPassive
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#262d3f] dark:bg-[#161a24] dark:text-slate-300'
                    }`}
                  >
                    <span>Lucky Passive {includeLuckyPassive ? '(Add / Replace)' : '(Off)'}</span>
                    <span
                      className={`flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        includeLuckyPassive ? 'bg-amber-500' : 'bg-slate-300 dark:bg-[#2a3142]'
                      }`}
                    >
                      <span
                        className={`h-3 w-3 rounded-full bg-white shadow transition-transform ${
                          includeLuckyPassive ? 'translate-x-3' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>
                )}
              </div>

              {/* Separate Max Level, Max Bond & Max Work Lv. 10 toggles */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  aria-pressed={maxLevel}
                  onClick={() => setMaxLevel((v) => !v)}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                    maxLevel
                      ? 'border-blue-500 bg-blue-600 text-white dark:bg-blue-500'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#11151e] dark:text-slate-200'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Max Lv. 80</span>
                </button>

                <button
                  type="button"
                  aria-pressed={maxBond}
                  onClick={() => setMaxBond((v) => !v)}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                    maxBond
                      ? 'border-pink-500 bg-pink-600 text-white dark:bg-pink-500'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#11151e] dark:text-slate-200'
                  }`}
                >
                  <Heart className="h-3.5 w-3.5" />
                  <span>Max Bond</span>
                </button>
              </div>
              <button
                type="button"
                aria-pressed={maxWork}
                onClick={() => setMaxWork((v) => !v)}
                className={`flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                  maxWork
                    ? 'border-emerald-500 bg-emerald-600 text-white dark:bg-emerald-500'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#11151e] dark:text-slate-200'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Max Work Suitability (Lv. 10)</span>
              </button>
              <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                {maxLevel ? 'Lv. 80 · 4★ · IV 100 · +20 Souls' : 'Standard Lv. 50 stats'}
                {' · '}
                {maxBond ? 'Bond 100%' : 'Bond 50%'}
                {maxWork ? ' · Work Lv. 10' : ''}
              </p>
            </div>
          </div>

          {/* Separate Editable Passive Skill & Active Skill Presets */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#232938] dark:bg-[#151924]">
            <PassivePresetControl
              presets={passivePresets}
              selectedId={effectivePassivePresetId}
              onSelect={setPassivePresetId}
              onUpsertPreset={onUpsertPassivePreset}
              onDeletePreset={onDeletePassivePreset}
              onResetDefaults={onResetPassivePresets}
              allowNone
              displayPassives={resolvedPassives}
              luckySwapNote={
                replacedPassiveName
                  ? `Lucky Passive ON: swapped least necessary passive (${replacedPassiveName}) → Lucky`
                  : null
              }
            />

            <div className="border-t border-slate-200 pt-3 dark:border-[#232938]">
              <ActiveSkillPresetControl
                presets={activePresets}
                selectedId={effectiveActivePresetId}
                onSelect={setActiveSkillPresetId}
                onUpsertPreset={onUpsertActivePreset}
                onDeletePreset={onDeleteActivePreset}
                onResetDefaults={onResetActivePresets}
                allowNone
                previewSkillIds={selectedActivePreset?.skills}
              />
              {selectedActivePreset?.summary && (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedActivePreset.summary}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Dedicated Grant Actions */}
        <div className="mt-5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Grant Actions
            </h3>
            {anyOverCapacity && (
              <button
                type="button"
                onClick={onExpandPalbox}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-500/40 bg-blue-500/10 px-2.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-500/20 dark:text-blue-300"
              >
                <Plus className="h-3 w-3" />
                <span>Expand Palbox (+600 slots)</span>
              </button>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {grantCounts.map((action) => {
              const over = action.count > availableSlots;
              return (
                <button
                  key={action.id}
                  type="button"
                  disabled={action.count === 0 || over}
                  title={over ? `Need ${action.count - availableSlots} more Palbox slots` : action.description}
                  onClick={() => {
                    onGrant(action.id, buildOptions());
                    onClose();
                  }}
                  className="flex flex-col items-start justify-between rounded-lg border border-blue-500/35 bg-blue-600/10 px-3 py-2.5 text-left transition-colors hover:border-blue-500 hover:bg-blue-600/20 disabled:cursor-not-allowed disabled:opacity-40 dark:border-blue-400/30 dark:bg-blue-500/10 dark:hover:bg-blue-500/20"
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-blue-700 dark:text-blue-300">
                      {action.label}
                    </span>
                    <span className="rounded bg-blue-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-blue-700 dark:text-blue-200">
                      {action.count}
                    </span>
                  </div>
                  <span className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                    {over ? `Need ${action.count - availableSlots} more slots` : action.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-200 pt-4 dark:border-[#232938]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-purple-500/50 px-3.5 text-xs font-semibold uppercase text-purple-700 hover:bg-purple-500/10 dark:text-purple-300"
          >
            <X className="h-3.5 w-3.5" />
            <span>Close</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 2b. Bulk Edit Already-Selected Pals Modal ───────────────── */
interface BulkEditPalsModalProps {
  open: boolean;
  selectedCount: number;
  passivePresets: PassivePreset[];
  activePresets: ActiveSkillPreset[];
  onUpsertPassivePreset: (preset: PassivePreset) => void;
  onDeletePassivePreset: (id: string) => void;
  onResetPassivePresets: () => void;
  onUpsertActivePreset: (preset: ActiveSkillPreset) => void;
  onDeleteActivePreset: (id: string) => void;
  onResetActivePresets: () => void;
  onClose: () => void;
  onApply: (options: BulkEditOptions) => void;
}

export function BulkEditPalsModal({
  open,
  selectedCount,
  passivePresets,
  activePresets,
  onUpsertPassivePreset,
  onDeletePassivePreset,
  onResetPassivePresets,
  onUpsertActivePreset,
  onDeleteActivePreset,
  onResetActivePresets,
  onClose,
  onApply,
}: BulkEditPalsModalProps) {
  const [setAwakened, setSetAwakened] = useState<'keep' | 'on' | 'off'>('keep');
  const [setAlpha, setSetAlpha] = useState<'keep' | 'on' | 'off'>('keep');
  const [setLucky, setSetLucky] = useState<'keep' | 'on' | 'off'>('keep');
  const [includeLuckyPassive, setIncludeLuckyPassive] = useState(false);
  const [maxLevel, setMaxLevel] = useState(false);
  const [maxBond, setMaxBond] = useState(false);
  const [maxWork, setMaxWork] = useState(false);
  const [applyPassives, setApplyPassives] = useState(false);
  const [passivePresetId, setPassivePresetId] = useState<string | null>(
    passivePresets[0]?.id ?? null,
  );
  const [applyActiveSkills, setApplyActiveSkills] = useState(false);
  const [activeSkillPresetId, setActiveSkillPresetId] = useState<string | null>(
    activePresets[0]?.id ?? null,
  );

  if (!open) return null;

  const effectivePassivePresetId =
    passivePresetId && passivePresets.some((p) => p.id === passivePresetId)
      ? passivePresetId
      : (passivePresets[0]?.id ?? null);
  const effectiveActivePresetId =
    activeSkillPresetId && activePresets.some((p) => p.id === activeSkillPresetId)
      ? activeSkillPresetId
      : (activePresets[0]?.id ?? null);

  const { passives: resolvedPassives, replacedPassiveName } = resolvePassivesWithLucky(
    effectivePassivePresetId,
    setLucky === 'on' && includeLuckyPassive,
    passivePresets,
  );
  const selectedActivePreset = activePresets.find((a) => a.id === effectiveActivePresetId);

  const triBtn = (
    label: string,
    val: 'keep' | 'on' | 'off',
    onChange: (next: 'keep' | 'on' | 'off') => void,
  ) => (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-[#262d3f] dark:bg-[#11151e]">
      <span className="text-xs font-medium text-slate-800 dark:text-slate-100">{label}</span>
      <div className="flex items-center rounded border border-slate-200 bg-slate-100 p-0.5 text-[10px] font-semibold dark:border-[#2b3245] dark:bg-[#171c28]">
        {(['keep', 'on', 'off'] as const).map((opt) => (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className={`rounded px-2 py-0.5 uppercase transition-colors ${
              val === opt
                ? opt === 'on'
                  ? 'bg-blue-600 text-white'
                  : opt === 'off'
                    ? 'bg-rose-600 text-white'
                    : 'bg-white text-slate-900 shadow-sm dark:bg-[#252c3e] dark:text-white'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bulk Edit Selected Pals"
        className="animate-modal-in relative z-10 max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#2a3040] dark:bg-[#11141c]"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Bulk Edit Selected Pals
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Updating{' '}
              <span className="font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                {selectedCount}
              </span>{' '}
              selected Pal{selectedCount === 1 ? '' : 's'} in place without duplicating slots.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 text-slate-500 hover:bg-slate-100 dark:border-[#343b4f] dark:text-slate-300 dark:hover:bg-[#1c2130]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[0.95fr_1.35fr]">
          {/* Traits & Upgrades */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#232938] dark:bg-[#151924]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Traits & Stat Upgrades
            </h3>
            {triBtn('Awakened', setAwakened, setSetAwakened)}
            {triBtn('Alpha Boss', setAlpha, setSetAlpha)}
            {triBtn('Lucky', setLucky, (v) => {
              setSetLucky(v);
              if (v !== 'on') setIncludeLuckyPassive(false);
            })}

            {setLucky === 'on' && applyPassives && (
              <button
                type="button"
                role="switch"
                aria-checked={includeLuckyPassive}
                onClick={() => setIncludeLuckyPassive((v) => !v)}
                className={`flex w-full items-center justify-between rounded-md border px-3 py-1.5 text-left text-[11px] font-medium ${
                  includeLuckyPassive
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-[#262d3f] dark:bg-[#11151e] dark:text-slate-300'
                }`}
              >
                <span>Lucky Passive {includeLuckyPassive ? '(Add / Replace)' : '(Off)'}</span>
                <span className="font-mono text-[10px] font-bold">
                  {includeLuckyPassive ? 'ON' : 'OFF'}
                </span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                aria-pressed={maxLevel}
                onClick={() => setMaxLevel((v) => !v)}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                  maxLevel
                    ? 'border-blue-500 bg-blue-600 text-white dark:bg-blue-500'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#11151e] dark:text-slate-200'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Max Lv. 80 &amp; IV/Souls</span>
              </button>
              <button
                type="button"
                aria-pressed={maxBond}
                onClick={() => setMaxBond((v) => !v)}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                  maxBond
                    ? 'border-pink-500 bg-pink-600 text-white dark:bg-pink-500'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#11151e] dark:text-slate-200'
                }`}
              >
                <Heart className="h-3.5 w-3.5" />
                <span>Max Bond (100%)</span>
              </button>
            </div>
            <button
              type="button"
              aria-pressed={maxWork}
              onClick={() => setMaxWork((v) => !v)}
              className={`flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                maxWork
                  ? 'border-emerald-500 bg-emerald-600 text-white dark:bg-emerald-500'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#11151e] dark:text-slate-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Max All Work Suitability (Lv. 10)</span>
            </button>
          </div>

          {/* Optional Passive & Active Skill Presets */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#232938] dark:bg-[#151924]">
            <div>
              <label className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <input
                  type="checkbox"
                  checked={applyPassives}
                  onChange={(e) => setApplyPassives(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-blue-600"
                />
                <span>Overwrite Passives with Preset</span>
              </label>
              <div className={applyPassives ? '' : 'pointer-events-none opacity-45'}>
                <PassivePresetControl
                  presets={passivePresets}
                  selectedId={effectivePassivePresetId}
                  onSelect={setPassivePresetId}
                  onUpsertPreset={onUpsertPassivePreset}
                  onDeletePreset={onDeletePassivePreset}
                  onResetDefaults={onResetPassivePresets}
                  displayPassives={resolvedPassives}
                  luckySwapNote={
                    replacedPassiveName
                      ? `Lucky Passive ON: swaps ${replacedPassiveName} → Lucky`
                      : null
                  }
                />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3 dark:border-[#232938]">
              <label className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <input
                  type="checkbox"
                  checked={applyActiveSkills}
                  onChange={(e) => setApplyActiveSkills(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-purple-600"
                />
                <span>Overwrite Active Moves with Preset</span>
              </label>
              <div className={applyActiveSkills ? '' : 'pointer-events-none opacity-45'}>
                <ActiveSkillPresetControl
                  presets={activePresets}
                  selectedId={effectiveActivePresetId}
                  onSelect={setActiveSkillPresetId}
                  onUpsertPreset={onUpsertActivePreset}
                  onDeletePreset={onDeleteActivePreset}
                  onResetDefaults={onResetActivePresets}
                  previewSkillIds={selectedActivePreset?.skills}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-[#232938]">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-md border border-slate-300 px-3.5 text-xs font-medium text-slate-600 dark:border-[#2d3548] dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApply({
                applyPassives,
                passivePresetId: effectivePassivePresetId,
                applyActiveSkills,
                activeSkillPresetId: effectiveActivePresetId,
                setAwakened,
                setAlpha,
                setLucky,
                includeLuckyPassive: setLucky === 'on' && includeLuckyPassive,
                maxLevel,
                maxBond,
                maxWork,
              });
              onClose();
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500 dark:bg-blue-500"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Apply to {selectedCount} Pal{selectedCount === 1 ? '' : 's'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 3. Edit Learned Skills Modal ────────────────────────────── */
interface EditLearnedSkillsModalProps {
  open: boolean;
  pal: PalInstance;
  palElements: PalElement[];
  onClose: () => void;
  onSave: (skillIds: string[]) => void;
}

export function EditLearnedSkillsModal({
  open,
  pal,
  palElements,
  onClose,
  onSave,
}: EditLearnedSkillsModalProps) {
  const [draft, setDraft] = useState<string[]>(pal.learnedSkills);
  const [pickId, setPickId] = useState<string>(SKILL_LIST[0]?.id ?? '');

  if (!open) return null;

  function addSkill() {
    if (!pickId || draft.includes(pickId)) return;
    setDraft((prev) => [...prev, pickId]);
  }

  function learnMatchingElements() {
    const matching = SKILL_LIST.filter((s) => palElements.includes(s.element))
      .slice(0, 12)
      .map((s) => s.id);
    setDraft((prev) => [...new Set([...prev, ...matching])]);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit Learned Skills"
        className="animate-modal-in relative z-10 w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#2a3040] dark:bg-[#11141c]"
      >
        <div className="flex items-start justify-between">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Edit Learned Skills
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 text-slate-500 hover:bg-slate-100 dark:border-[#343b4f] dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Picker + Add button */}
        <div className="mt-4 flex items-center gap-2">
          <select
            value={pickId}
            onChange={(e) => setPickId(e.target.value)}
            className="h-9 flex-1 rounded-md border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 dark:border-[#2e3548] dark:bg-[#171b26] dark:text-white"
          >
            {SKILL_LIST.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.element} · {s.power} Pwr)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addSkill}
            aria-label="Add Skill"
            title="Add Skill"
            className="flex h-9 w-9 items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-500 dark:bg-blue-500"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Skill list or empty mascot state */}
        <div className="mt-4 max-h-72 space-y-1.5 overflow-y-auto">
          {draft.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 py-10 text-sm text-slate-500 dark:border-[#2a3142] dark:text-slate-400">
              <div className="flex items-center gap-2">
                <span className="font-semibold">No skills learned</span>
                <img
                  src="/assets/pals/pinkcat.webp"
                  alt=""
                  className="h-7 w-7 object-contain"
                />
              </div>
            </div>
          ) : (
            draft.map((id) => {
              const sk = SKILL_MAP[id];
              return (
                <div
                  key={id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-[#242a3a] dark:bg-[#171b26]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {sk && <ElementIcon element={sk.element} sizeClass="w-4.5 h-4.5" />}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {sk?.name ?? id}
                      </div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {sk?.description || sk?.element}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {sk && (
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-300">
                        {sk.power} Pwr
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => prev.filter((x) => x !== id))}
                      aria-label={`Remove ${sk?.name ?? id}`}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer bulk actions */}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-[#242a3a]">
          <button
            type="button"
            onClick={learnMatchingElements}
            title="Learn All Skills Matching Pal Type"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2e3548] dark:bg-[#171b26] dark:text-slate-300"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Learn Matching Type</span>
          </button>
          <button
            type="button"
            onClick={() => setDraft([])}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-[#2e3548] dark:text-slate-300"
          >
            <Eraser className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-md border border-slate-300 px-3 text-xs dark:border-[#2e3548] dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="inline-flex h-8 items-center gap-1 rounded-md bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-500 dark:bg-blue-500"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
        </div>
      </div>
    </div>
  );
}
