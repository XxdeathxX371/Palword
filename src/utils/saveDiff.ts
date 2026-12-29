import type { PalInstance, PlayerProfile, WorldSaveState } from '../types/palstudio';

export interface DiffEntry {
  section: 'Player' | 'Inventory' | 'Pal' | 'Palbox' | 'DPS' | 'Global';
  id: string;
  label: string;
  kind: 'added' | 'removed' | 'modified';
  fields: string[];
}

export interface WorldDiffSummary {
  count: number;
  entries: DiffEntry[];
}

function stableJson(value: unknown): string {
  return JSON.stringify(value);
}

function palSection(pal: PalInstance): DiffEntry['section'] {
  if (pal.container === 'dimension') return 'DPS';
  if (pal.container === 'global') return 'Global';
  if (pal.container === 'palbox') return 'Palbox';
  return 'Pal';
}

function diffPal(before: PalInstance, after: PalInstance): string[] {
  const changed: string[] = [];
  const keys = Object.keys({ ...before, ...after }) as Array<keyof PalInstance>;
  for (const key of keys) {
    if (stableJson(before[key]) !== stableJson(after[key])) {
      changed.push(String(key));
    }
  }
  return changed;
}

function diffPlayer(before: PlayerProfile, after: PlayerProfile): { playerFields: string[]; invChanged: boolean } {
  const playerFields: string[] = [];
  const invKeys = new Set<string>(['inventory', 'keyItems', 'equipment']);
  let invChanged = false;
  const keys = Object.keys({ ...before, ...after }) as Array<keyof PlayerProfile>;
  for (const key of keys) {
    if (stableJson(before[key]) !== stableJson(after[key])) {
      if (invKeys.has(String(key))) invChanged = true;
      else playerFields.push(String(key));
    }
  }
  return { playerFields, invChanged };
}

/**
 * Compute an exact semantic diff between the last loaded/saved baseline world and the current world.
 * Toggling a flag off and back on (or clicking Undo back to baseline) yields count === 0.
 */
export function computeWorldDiff(
  baseline: WorldSaveState | null,
  current: WorldSaveState | null,
): WorldDiffSummary {
  if (!baseline || !current) return { count: 0, entries: [] };
  if (baseline === current) return { count: 0, entries: [] };

  const entries: DiffEntry[] = [];

  // Compare players & inventories
  const basePlayers = new Map(baseline.players.map((p) => [p.id, p]));
  const currPlayers = new Map(current.players.map((p) => [p.id, p]));
  for (const [id, curr] of currPlayers) {
    const prev = basePlayers.get(id);
    if (!prev) {
      entries.push({ section: 'Player', id, label: curr.name || id, kind: 'added', fields: ['new player'] });
      continue;
    }
    const { playerFields, invChanged } = diffPlayer(prev, curr);
    if (playerFields.length > 0) {
      entries.push({ section: 'Player', id, label: curr.name || id, kind: 'modified', fields: playerFields });
    }
    if (invChanged) {
      const invFields: string[] = [];
      if (stableJson(prev.inventory) !== stableJson(curr.inventory)) invFields.push('inventory');
      if (stableJson(prev.keyItems) !== stableJson(curr.keyItems)) invFields.push('keyItems');
      if (stableJson(prev.equipment) !== stableJson(curr.equipment)) invFields.push('equipment');
      entries.push({ section: 'Inventory', id: `${id}:inv`, label: `${curr.name} Loadout`, kind: 'modified', fields: invFields });
    }
  }

  // Compare Pals across Party, Palbox, Base, DPS, and Global Storage by unique GUID (uid)
  const basePals = new Map(baseline.pals.map((p) => [p.uid, p]));
  const currPals = new Map(current.pals.map((p) => [p.uid, p]));

  for (const [uid, curr] of currPals) {
    const prev = basePals.get(uid);
    if (!prev) {
      entries.push({
        section: palSection(curr),
        id: uid,
        label: curr.nickname || curr.entityId,
        kind: 'added',
        fields: [`${curr.container} #${curr.slotIndex}`],
      });
      continue;
    }
    const fields = diffPal(prev, curr);
    if (fields.length > 0) {
      entries.push({
        section: palSection(curr),
        id: uid,
        label: curr.nickname || curr.entityId,
        kind: 'modified',
        fields,
      });
    }
  }

  for (const [uid, prev] of basePals) {
    if (!currPals.has(uid)) {
      entries.push({
        section: palSection(prev),
        id: uid,
        label: prev.nickname || prev.entityId,
        kind: 'removed',
        fields: [`removed from ${prev.container}`],
      });
    }
  }

  return { count: entries.length, entries };
}

/** Generate a fresh RFC-4122 v4 GUID for cloning Pals across Palbox, *_dps.sav, and GlobalPalStorage.sav. */
export function generateFreshGuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Clamp numeric editor values strictly within valid Palworld bounds before commit/save. */
export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}
