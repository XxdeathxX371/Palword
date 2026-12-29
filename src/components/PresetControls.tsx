import { useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  PASSIVE_LIST,
  PASSIVE_MAP,
  SKILL_LIST,
  SKILL_MAP,
} from '../assets/entities';
import { LUCKY_PASSIVE_ID } from '../data/palworldData';
import type { ActiveSkillPreset, PassivePreset } from '../types/palstudio';
import { ElementIcon } from './Sprites';

interface PassivePresetControlProps {
  presets: PassivePreset[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onUpsertPreset: (preset: PassivePreset) => void;
  onDeletePreset: (id: string) => void;
  onResetDefaults: () => void;
  allowNone?: boolean;
  onApply?: (presetId: string) => void;
  currentPalPassives?: string[];
  displayPassives?: string[];
  luckySwapNote?: string | null;
}

export function PassivePresetControl({
  presets,
  selectedId,
  onSelect,
  onUpsertPreset,
  onDeletePreset,
  onResetDefaults,
  allowNone = false,
  onApply,
  currentPalPassives,
  displayPassives,
  luckySwapNote,
}: PassivePresetControlProps) {
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [namingMode, setNamingMode] = useState<'new' | 'rename' | null>(null);
  const [nameInput, setNameInput] = useState('');

  const selected = presets.find((p) => p.id === selectedId) ?? null;
  const shownPassives = displayPassives ?? selected?.passives ?? [];

  function handleSlotPick(slotIdx: number, passiveId: string | null) {
    if (!selected) return;
    const next = [...selected.passives];
    if (passiveId) {
      next[slotIdx] = passiveId;
    } else {
      next.splice(slotIdx, 1);
    }
    const cleaned = Array.from(new Set(next.filter(Boolean))).slice(0, 4);
    onUpsertPreset({ ...selected, passives: cleaned });
    setEditingSlot(null);
  }

  function startNewPreset(fromPassives?: string[]) {
    setNamingMode('new');
    setNameInput('');
    if (fromPassives && fromPassives.length > 0) {
      const id = `custom-passive-${Date.now()}`;
      onUpsertPreset({
        id,
        name: `Custom Passives ${presets.length + 1}`,
        summary: 'Custom passive preset',
        passives: fromPassives.slice(0, 4),
        isCustom: true,
      });
      onSelect(id);
      setNamingMode('rename');
      setNameInput(`Custom Passives ${presets.length + 1}`);
    }
  }

  function commitName() {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setNamingMode(null);
      return;
    }
    if (namingMode === 'new') {
      const id = `custom-passive-${Date.now()}`;
      const basePassives = selected?.passives ?? PASSIVE_LIST.slice(0, 4).map((p) => p.id);
      onUpsertPreset({
        id,
        name: trimmed,
        summary: 'Custom passive preset',
        passives: [...basePassives],
        isCustom: true,
      });
      onSelect(id);
    } else if (namingMode === 'rename' && selected) {
      onUpsertPreset({ ...selected, name: trimmed });
    }
    setNamingMode(null);
    setNameInput('');
  }

  function duplicateSelected() {
    if (!selected) return;
    const id = `custom-passive-${Date.now()}`;
    onUpsertPreset({
      ...selected,
      id,
      name: `${selected.name} Copy`,
      isCustom: true,
    });
    onSelect(id);
  }

  const filteredPassives = PASSIVE_LIST.filter((p) =>
    `${p.name} ${p.id}`.toLowerCase().includes(search.trim().toLowerCase()),
  ).slice(0, 50);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-xs font-semibold text-slate-900 dark:text-white">
          Passive Skill Preset
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => startNewPreset()}
            title="New passive preset"
            className="inline-flex h-6 items-center gap-1 rounded border border-slate-300 bg-white px-1.5 text-[10px] font-semibold text-slate-700 hover:border-blue-500 dark:border-[#2d3548] dark:bg-[#11151e] dark:text-slate-200"
          >
            <Plus className="h-3 w-3" />
            <span>New</span>
          </button>
          {currentPalPassives && (
            <button
              type="button"
              onClick={() => startNewPreset(currentPalPassives)}
              title="Save this Pal's passives as a new preset"
              className="inline-flex h-6 items-center gap-1 rounded border border-blue-500/40 bg-blue-500/10 px-1.5 text-[10px] font-semibold text-blue-600 hover:bg-blue-500/20 dark:text-blue-300"
            >
              <Save className="h-3 w-3" />
              <span>Save Pal</span>
            </button>
          )}
          {selected && (
            <>
              <button
                type="button"
                onClick={() => {
                  setNamingMode('rename');
                  setNameInput(selected.name);
                }}
                title="Rename preset"
                className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-600 hover:text-blue-500 dark:border-[#2d3548] dark:bg-[#11151e] dark:text-slate-300"
              >
                <Edit3 className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={duplicateSelected}
                title="Duplicate preset"
                className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-600 hover:text-blue-500 dark:border-[#2d3548] dark:bg-[#11151e] dark:text-slate-300"
              >
                <Copy className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={presets.length <= 1 && !allowNone}
                onClick={() => {
                  const idToDelete = selected.id;
                  const fallback = presets.find((p) => p.id !== idToDelete)?.id ?? null;
                  onDeletePreset(idToDelete);
                  onSelect(allowNone ? null : fallback);
                }}
                title="Delete preset"
                className="flex h-6 w-6 items-center justify-center rounded border border-rose-500/35 text-rose-500 hover:bg-rose-500/10 disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onResetDefaults}
            title="Reset default presets"
            className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-500 hover:text-slate-900 dark:border-[#2d3548] dark:bg-[#11151e] dark:text-slate-400"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {namingMode && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            autoFocus
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && commitName()}
            placeholder={namingMode === 'new' ? 'New preset name…' : 'Rename preset…'}
            className="h-7 flex-1 rounded border border-blue-500 bg-white px-2 text-xs text-slate-900 focus:outline-none dark:bg-[#0d1017] dark:text-white"
          />
          <button
            type="button"
            onClick={commitName}
            className="flex h-7 items-center gap-1 rounded bg-blue-600 px-2 text-[11px] font-semibold text-white"
          >
            <Check className="h-3 w-3" />
            <span>Save</span>
          </button>
          <button
            type="button"
            onClick={() => setNamingMode(null)}
            className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 text-slate-500 dark:border-[#2d3548]"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="flex gap-1.5">
        <select
          aria-label="Passive Skill Preset"
          value={selectedId ?? ''}
          onChange={(e) => {
            onSelect(e.target.value || null);
            setEditingSlot(null);
          }}
          className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-[#2d3548] dark:bg-[#11151e] dark:text-white"
        >
          {allowNone && <option value="">None (Default)</option>}
          {presets.map((pr) => (
            <option key={pr.id} value={pr.id}>
              {pr.name}
            </option>
          ))}
        </select>
        {onApply && selected && (
          <button
            type="button"
            onClick={() => onApply(selected.id)}
            className="h-8 shrink-0 rounded-md bg-blue-600 px-3 text-[11px] font-semibold text-white hover:bg-blue-500 dark:bg-blue-500"
          >
            Apply
          </button>
        )}
      </div>

      {/* Clickable 4 passive slots */}
      {selected && (
        <div className="grid grid-cols-2 gap-1.5">
          {[0, 1, 2, 3].map((slotIdx) => {
            const pid = shownPassives[slotIdx];
            const ps = pid ? PASSIVE_MAP[pid] : undefined;
            const isLucky = pid === LUCKY_PASSIVE_ID;
            return (
              <button
                key={slotIdx}
                type="button"
                onClick={() => {
                  setEditingSlot(editingSlot === slotIdx ? null : slotIdx);
                  setSearch('');
                }}
                title="Click to change or clear passive slot"
                className={`flex h-7 items-center justify-between gap-1 rounded border px-2 text-left text-[11px] transition-colors ${
                  editingSlot === slotIdx
                    ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-200'
                    : isLucky
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-[#2a3142] dark:bg-[#11151e] dark:text-slate-300'
                }`}
              >
                <span className="truncate font-medium">{ps?.name ?? 'Empty slot'}</span>
                <span className="font-mono text-[9px] text-slate-400">#{slotIdx + 1}</span>
              </button>
            );
          })}
        </div>
      )}

      {editingSlot !== null && selected && (
        <div className="rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-[#2d3549] dark:bg-[#0e121a]">
          <div className="mb-1.5 flex items-center gap-1.5">
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Pick passive for slot #${editingSlot + 1}…`}
              className="h-7 flex-1 rounded border border-slate-300 bg-slate-50 px-2 text-xs dark:border-[#2f374c] dark:bg-[#151a26] dark:text-white"
            />
            {selected.passives[editingSlot] && (
              <button
                type="button"
                onClick={() => handleSlotPick(editingSlot, null)}
                className="h-7 rounded border border-rose-500/40 px-2 text-[10px] font-semibold text-rose-500 hover:bg-rose-500/10"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditingSlot(null)}
              className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 text-slate-500 dark:border-[#2f374c]"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto">
            {filteredPassives.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSlotPick(editingSlot, p.id)}
                className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs hover:bg-slate-100 dark:hover:bg-[#1f2536]"
              >
                <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                  {p.name}
                </span>
                <span className="font-mono text-[10px] text-slate-400">R{p.rank}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {luckySwapNote && (
        <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
          {luckySwapNote}
        </p>
      )}
    </div>
  );
}

/* ── Active Skill Preset Control ─────────────────────────────── */
interface ActiveSkillPresetControlProps {
  presets: ActiveSkillPreset[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onUpsertPreset: (preset: ActiveSkillPreset) => void;
  onDeletePreset: (id: string) => void;
  onResetDefaults: () => void;
  allowNone?: boolean;
  onApply?: (presetId: string) => void;
  currentPalSkills?: string[];
  previewSkillIds?: string[];
}

export function ActiveSkillPresetControl({
  presets,
  selectedId,
  onSelect,
  onUpsertPreset,
  onDeletePreset,
  onResetDefaults,
  allowNone = false,
  onApply,
  currentPalSkills,
  previewSkillIds,
}: ActiveSkillPresetControlProps) {
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [namingMode, setNamingMode] = useState<'new' | 'rename' | null>(null);
  const [nameInput, setNameInput] = useState('');

  const selected = presets.find((p) => p.id === selectedId) ?? null;
  const shownSkillIds = previewSkillIds ?? selected?.skills ?? [];

  function handleSlotPick(slotIdx: number, skillId: string | null) {
    if (!selected) return;
    const base = [...(selected.skills ?? [])];
    if (skillId) {
      base[slotIdx] = skillId;
    } else {
      base.splice(slotIdx, 1);
    }
    const cleaned = Array.from(new Set(base.filter(Boolean))).slice(0, 3);
    // Once user customizes a skill slot, mark it as explicit skills preset so edits stick
    onUpsertPreset({
      ...selected,
      skills: cleaned,
      isCustom: true,
    });
    setEditingSlot(null);
  }

  function startNewPreset(fromSkills?: string[]) {
    if (fromSkills && fromSkills.length > 0) {
      const id = `custom-active-${Date.now()}`;
      const newName = `Custom Moves ${presets.length + 1}`;
      onUpsertPreset({
        id,
        name: newName,
        summary: 'Custom active skill loadout',
        skills: fromSkills.slice(0, 3),
        isCustom: true,
      });
      onSelect(id);
      setNamingMode('rename');
      setNameInput(newName);
      return;
    }
    setNamingMode('new');
    setNameInput('');
  }

  function commitName() {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setNamingMode(null);
      return;
    }
    if (namingMode === 'new') {
      const id = `custom-active-${Date.now()}`;
      const baseSkills = selected?.skills ?? SKILL_LIST.slice(0, 3).map((s) => s.id);
      onUpsertPreset({
        id,
        name: trimmed,
        summary: 'Custom active skill loadout',
        skills: [...baseSkills],
        isCustom: true,
      });
      onSelect(id);
    } else if (namingMode === 'rename' && selected) {
      onUpsertPreset({ ...selected, name: trimmed });
    }
    setNamingMode(null);
    setNameInput('');
  }

  function duplicateSelected() {
    if (!selected) return;
    const id = `custom-active-${Date.now()}`;
    onUpsertPreset({
      ...selected,
      id,
      name: `${selected.name} Copy`,
      skills: [...(shownSkillIds.length ? shownSkillIds : selected.skills ?? [])].slice(0, 3),
      isCustom: true,
    });
    onSelect(id);
  }

  const filteredSkills = SKILL_LIST.filter((s) =>
    `${s.name} ${s.element} ${s.id}`.toLowerCase().includes(search.trim().toLowerCase()),
  ).slice(0, 50);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-xs font-semibold text-slate-900 dark:text-white">
          Active Skill Preset
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => startNewPreset()}
            title="New active skill preset"
            className="inline-flex h-6 items-center gap-1 rounded border border-slate-300 bg-white px-1.5 text-[10px] font-semibold text-slate-700 hover:border-purple-500 dark:border-[#2d3548] dark:bg-[#11151e] dark:text-slate-200"
          >
            <Plus className="h-3 w-3" />
            <span>New</span>
          </button>
          {currentPalSkills && (
            <button
              type="button"
              onClick={() => startNewPreset(currentPalSkills)}
              title="Save this Pal's active skills as a new preset"
              className="inline-flex h-6 items-center gap-1 rounded border border-purple-500/40 bg-purple-500/10 px-1.5 text-[10px] font-semibold text-purple-600 hover:bg-purple-500/20 dark:text-purple-300"
            >
              <Save className="h-3 w-3" />
              <span>Save Pal</span>
            </button>
          )}
          {selected && (
            <>
              <button
                type="button"
                onClick={() => {
                  setNamingMode('rename');
                  setNameInput(selected.name);
                }}
                title="Rename preset"
                className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-600 hover:text-purple-500 dark:border-[#2d3548] dark:bg-[#11151e] dark:text-slate-300"
              >
                <Edit3 className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={duplicateSelected}
                title="Duplicate preset"
                className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-600 hover:text-purple-500 dark:border-[#2d3548] dark:bg-[#11151e] dark:text-slate-300"
              >
                <Copy className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={presets.length <= 1 && !allowNone}
                onClick={() => {
                  const idToDelete = selected.id;
                  const fallback = presets.find((p) => p.id !== idToDelete)?.id ?? null;
                  onDeletePreset(idToDelete);
                  onSelect(allowNone ? null : fallback);
                }}
                title="Delete preset"
                className="flex h-6 w-6 items-center justify-center rounded border border-rose-500/35 text-rose-500 hover:bg-rose-500/10 disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onResetDefaults}
            title="Reset default active skill presets"
            className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-500 hover:text-slate-900 dark:border-[#2d3548] dark:bg-[#11151e] dark:text-slate-400"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {namingMode && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            autoFocus
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && commitName()}
            placeholder={namingMode === 'new' ? 'New preset name…' : 'Rename preset…'}
            className="h-7 flex-1 rounded border border-purple-500 bg-white px-2 text-xs text-slate-900 focus:outline-none dark:bg-[#0d1017] dark:text-white"
          />
          <button
            type="button"
            onClick={commitName}
            className="flex h-7 items-center gap-1 rounded bg-purple-600 px-2 text-[11px] font-semibold text-white"
          >
            <Check className="h-3 w-3" />
            <span>Save</span>
          </button>
          <button
            type="button"
            onClick={() => setNamingMode(null)}
            className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 text-slate-500 dark:border-[#2d3548]"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="flex gap-1.5">
        <select
          aria-label="Active Skill Preset"
          value={selectedId ?? ''}
          onChange={(e) => {
            onSelect(e.target.value || null);
            setEditingSlot(null);
          }}
          className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-[#2d3548] dark:bg-[#11151e] dark:text-white"
        >
          {allowNone && <option value="">None (Default)</option>}
          {presets.map((pr) => (
            <option key={pr.id} value={pr.id}>
              {pr.name}
            </option>
          ))}
        </select>
        {onApply && selected && (
          <button
            type="button"
            onClick={() => onApply(selected.id)}
            className="h-8 shrink-0 rounded-md bg-purple-600 px-3 text-[11px] font-semibold text-white hover:bg-purple-500 dark:bg-purple-500"
          >
            Apply
          </button>
        )}
      </div>

      {/* Visible & Editable 3 Active Skill Slots */}
      {selected && (
        <div className="space-y-1">
          {[0, 1, 2].map((slotIdx) => {
            const skId = shownSkillIds[slotIdx];
            const sk = skId ? SKILL_MAP[skId] : undefined;
            return (
              <button
                key={slotIdx}
                type="button"
                onClick={() => {
                  setEditingSlot(editingSlot === slotIdx ? null : slotIdx);
                  setSearch('');
                }}
                title="Click to change or clear active skill"
                className={`flex h-7 w-full items-center justify-between gap-2 rounded border px-2 text-left text-[11px] transition-colors ${
                  editingSlot === slotIdx
                    ? 'border-purple-500 bg-purple-500/15 text-purple-700 dark:text-purple-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-purple-400 dark:border-[#2a3142] dark:bg-[#11151e] dark:text-slate-200'
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {sk && <ElementIcon element={sk.element} sizeClass="w-3.5 h-3.5" />}
                  <span className="truncate font-medium">{sk?.name ?? 'Empty slot'}</span>
                </span>
                {sk && (
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400">
                    {sk.power} Pwr · {sk.cooldown}s
                  </span>
                )}
              </button>
            );
          })}
          {selected.strategy === 'element_match' && !selected.isCustom && (
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Auto-matches each Pal&apos;s element (click any slot to pin custom moves).
            </p>
          )}
        </div>
      )}

      {editingSlot !== null && selected && (
        <div className="rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-[#2d3549] dark:bg-[#0e121a]">
          <div className="mb-1.5 flex items-center gap-1.5">
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search move for slot #${editingSlot + 1}…`}
              className="h-7 flex-1 rounded border border-slate-300 bg-slate-50 px-2 text-xs dark:border-[#2f374c] dark:bg-[#151a26] dark:text-white"
            />
            {shownSkillIds[editingSlot] && (
              <button
                type="button"
                onClick={() => handleSlotPick(editingSlot, null)}
                className="h-7 rounded border border-rose-500/40 px-2 text-[10px] font-semibold text-rose-500 hover:bg-rose-500/10"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditingSlot(null)}
              className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 text-slate-500 dark:border-[#2f374c]"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="max-h-40 space-y-1 overflow-y-auto">
            {filteredSkills.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => handleSlotPick(editingSlot, s.id)}
                className="flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-slate-100 dark:hover:bg-[#1f2536]"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <ElementIcon element={s.element} sizeClass="w-3.5 h-3.5" />
                  <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                    {s.name}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400">
                  {s.power} · {s.cooldown}s
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
