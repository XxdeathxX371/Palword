import itemsManifestRaw from '../data/manifests/items.manifest.json';
import npcsManifestRaw from '../data/manifests/npcs.manifest.json';
import palsManifestRaw from '../data/manifests/pals.manifest.json';
import type { WorldSaveState } from '../types/palstudio';

export type AssetMatchStatus = 'verified' | 'fallback' | 'missing';

export interface ResolvedAsset {
  category: 'pal' | 'npc' | 'item';
  rawId: string;
  friendlyName: string;
  src: string;
  remoteSrc?: string;
  status: AssetMatchStatus;
  matchType: 'verified' | 'variant' | 'fallback' | 'missing';
  baseId?: string;
}

interface PalManifestEntry {
  id: string;
  name: string;
  paldeckId?: string;
  sprite: string;
  remoteUrl?: string;
  matchType: 'verified' | 'variant' | 'fallback';
  baseId?: string;
  assetBytes: number;
  assetSha256: string;
}

interface NpcManifestEntry {
  id: string;
  name: string;
  kind: 'npc' | 'merchant';
  sprite: string;
  remoteUrl?: string;
  matchType: 'verified' | 'fallback';
  assetBytes: number;
  assetSha256: string;
}

interface ItemManifestEntry {
  id: string;
  name: string;
  typeA?: string;
  typeB?: string;
  icon: string;
  remoteUrl?: string;
  matchType: 'verified' | 'fallback';
  assetBytes: number;
  assetSha256: string;
}

const palsManifest = palsManifestRaw as {
  schemaVersion: string;
  catalogVersion: string;
  fallbackIcon: string;
  count: number;
  variantToBaseMap: Record<string, string>;
  entries: Record<string, PalManifestEntry>;
};

const npcsManifest = npcsManifestRaw as {
  schemaVersion: string;
  catalogVersion: string;
  fallbackIcon: string;
  count: number;
  entries: Record<string, NpcManifestEntry>;
};

const itemsManifest = itemsManifestRaw as {
  schemaVersion: string;
  catalogVersion: string;
  fallbackIcon: string;
  count: number;
  entries: Record<string, ItemManifestEntry>;
};

export const MANIFEST_VERSIONS = {
  pals: { version: palsManifest.catalogVersion, count: palsManifest.count, fallback: palsManifest.fallbackIcon },
  npcs: { version: npcsManifest.catalogVersion, count: npcsManifest.count, fallback: npcsManifest.fallbackIcon },
  items: { version: itemsManifest.catalogVersion, count: itemsManifest.count, fallback: itemsManifest.fallbackIcon },
};

const PALWORLD_DB_ORIGIN = 'https://www.palworld-db.com';
const PREFIX_STRIP_RE = /^(?:boss_|predator_|gym_|arena_|raid_|oilrig_|summon_|quest_[a-z0-9]+_)/i;
const SUFFIX_STRIP_RE = /_(?:oilrig|quest_[a-z0-9_]+|boss|predator|arena|raid|invader|wild|npc|gym|summon|tower|alpha|variant|normal|hard|ex|max|avatar|servant|otomo|capture[0-9]*|0[0-9]|1[0-9]|2)$/i;

const VARIANT_TO_BASE_LOWER = new Map<string, string>();
for (const [k, v] of Object.entries(palsManifest.variantToBaseMap)) {
  VARIANT_TO_BASE_LOWER.set(k.toLowerCase(), v);
}

const PAL_ENTRIES_LOWER = new Map<string, PalManifestEntry>();
for (const [k, v] of Object.entries(palsManifest.entries)) {
  PAL_ENTRIES_LOWER.set(k.toLowerCase(), v);
}

const NPC_ENTRIES_LOWER = new Map<string, NpcManifestEntry>();
for (const [k, v] of Object.entries(npcsManifest.entries)) {
  NPC_ENTRIES_LOWER.set(k.toLowerCase(), v);
}

const ITEM_ENTRIES_LOWER = new Map<string, ItemManifestEntry>();
for (const [k, v] of Object.entries(itemsManifest.entries)) {
  ITEM_ENTRIES_LOWER.set(k.toLowerCase(), v);
}

function stripVariantAffixes(rawId: string): string {
  let cur = rawId.trim();
  for (let i = 0; i < 4; i += 1) {
    const next = cur.replace(PREFIX_STRIP_RE, '').replace(SUFFIX_STRIP_RE, '');
    if (!next || next === cur) break;
    cur = next;
  }
  return cur;
}

/**
 * Single central image & metadata resolver for Pals, NPCs/Humans, and Items.
 * Uses local bundled manifest first, then normalized variant base lookups + palworld-db.com remote fallback.
 */
export function resolveEntityAsset(rawId: string | undefined | null): ResolvedAsset {
  const id = (rawId ?? '').trim();
  if (!id) {
    return {
      category: 'pal',
      rawId: '',
      friendlyName: 'Unknown',
      src: palsManifest.fallbackIcon,
      status: 'missing',
      matchType: 'missing',
    };
  }

  // 1. Exact NPC / Human manifest lookup (never swaps a Pal icon onto an NPC)
  const npcExact = npcsManifest.entries[id] ?? NPC_ENTRIES_LOWER.get(id.toLowerCase());
  if (npcExact) {
    return {
      category: 'npc',
      rawId: npcExact.id,
      friendlyName: npcExact.name,
      src: npcExact.sprite,
      remoteSrc: npcExact.remoteUrl,
      status: npcExact.matchType === 'verified' ? 'verified' : 'fallback',
      matchType: npcExact.matchType,
    };
  }

  // 2. Exact Pal manifest lookup (case-insensitive)
  const palExact = palsManifest.entries[id] ?? PAL_ENTRIES_LOWER.get(id.toLowerCase());
  if (palExact) {
    return {
      category: 'pal',
      rawId: palExact.id,
      friendlyName: palExact.name,
      src: palExact.sprite,
      remoteSrc: palExact.remoteUrl ?? `${PALWORLD_DB_ORIGIN}/pals/${palExact.baseId || palExact.id}.png`,
      status: palExact.matchType === 'fallback' ? 'fallback' : 'verified',
      matchType: palExact.matchType,
      baseId: palExact.baseId,
    };
  }

  // 3. Explicit verified variant-to-base map (BOSS_, PREDATOR_, GYM_, SUMMON_, RAID_, Arena_, etc.)
  const mappedBaseId = palsManifest.variantToBaseMap[id] ?? VARIANT_TO_BASE_LOWER.get(id.toLowerCase());
  if (mappedBaseId) {
    const baseEntry = palsManifest.entries[mappedBaseId] ?? PAL_ENTRIES_LOWER.get(mappedBaseId.toLowerCase());
    if (baseEntry) {
      return {
        category: 'pal',
        rawId: id,
        friendlyName: baseEntry.name,
        src: baseEntry.sprite,
        remoteSrc: baseEntry.remoteUrl ?? `${PALWORLD_DB_ORIGIN}/pals/${baseEntry.id}.png`,
        status: baseEntry.matchType === 'fallback' ? 'fallback' : 'verified',
        matchType: baseEntry.matchType === 'fallback' ? 'fallback' : 'variant',
        baseId: baseEntry.id,
      };
    }
  }

  // 4. Normalized prefix/suffix stripping (handles any casing or unlisted BOSS_/GYM_/SUMMON_/RAID_/*_otomo variants)
  const stripped = stripVariantAffixes(id);
  if (stripped && stripped.toLowerCase() !== id.toLowerCase()) {
    const npcStripped = NPC_ENTRIES_LOWER.get(stripped.toLowerCase());
    if (npcStripped) {
      return {
        category: 'npc',
        rawId: id,
        friendlyName: npcStripped.name,
        src: npcStripped.sprite,
        remoteSrc: npcStripped.remoteUrl,
        status: npcStripped.matchType === 'verified' ? 'verified' : 'fallback',
        matchType: npcStripped.matchType,
      };
    }
    const palStripped = PAL_ENTRIES_LOWER.get(stripped.toLowerCase());
    if (palStripped) {
      return {
        category: 'pal',
        rawId: id,
        friendlyName: palStripped.name,
        src: palStripped.sprite,
        remoteSrc: palStripped.remoteUrl ?? `${PALWORLD_DB_ORIGIN}/pals/${palStripped.id}.png`,
        status: palStripped.matchType === 'fallback' ? 'fallback' : 'verified',
        matchType: palStripped.matchType === 'fallback' ? 'fallback' : 'variant',
        baseId: palStripped.id,
      };
    }
  }

  // 5. Unmapped ID: preserve raw ID verbatim, synthesize palworld-db.com remote fallback before category fallback
  const looksHuman = /^(npc|male_|female_|police_|salesperson|paldealer|robbery_|invader|arena_|believer|firecult|hunter|viking|ninja|scientist)/i.test(stripped || id);
  if (looksHuman) {
    return {
      category: 'npc',
      rawId: id,
      friendlyName: id,
      src: npcsManifest.fallbackIcon,
      remoteSrc: `${PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Male.png`,
      status: 'missing',
      matchType: 'missing',
    };
  }

  return {
    category: 'pal',
    rawId: id,
    friendlyName: id,
    src: palsManifest.fallbackIcon,
    remoteSrc: `${PALWORLD_DB_ORIGIN}/pals/${stripped || id}.png`,
    status: 'missing',
    matchType: 'missing',
  };
}

export function resolveItemAsset(rawId: string | undefined | null): ResolvedAsset {
  const id = (rawId ?? '').trim();
  if (!id) {
    return {
      category: 'item',
      rawId: '',
      friendlyName: 'Unknown Item',
      src: itemsManifest.fallbackIcon,
      status: 'missing',
      matchType: 'missing',
    };
  }

  const exact = itemsManifest.entries[id] ?? ITEM_ENTRIES_LOWER.get(id.toLowerCase());
  if (exact) {
    return {
      category: 'item',
      rawId: exact.id,
      friendlyName: exact.name,
      src: exact.icon,
      remoteSrc: exact.remoteUrl ?? `${PALWORLD_DB_ORIGIN}/items/T_itemicon_${exact.id}.png`,
      status: exact.matchType === 'verified' ? 'verified' : 'fallback',
      matchType: exact.matchType,
    };
  }

  const normalizedBaseId = id
    .replace(/^Blueprint_/i, '')
    .replace(/_(?:[1-5]|0[1-9])$/i, '');
  if (normalizedBaseId && normalizedBaseId.toLowerCase() !== id.toLowerCase()) {
    const baseEntry =
      itemsManifest.entries[normalizedBaseId] ??
      ITEM_ENTRIES_LOWER.get(normalizedBaseId.toLowerCase());
    if (baseEntry) {
      return {
        category: 'item',
        rawId: id,
        friendlyName: baseEntry.name,
        src: baseEntry.icon,
        remoteSrc: baseEntry.remoteUrl ?? `${PALWORLD_DB_ORIGIN}/items/T_itemicon_${id}.png`,
        status: baseEntry.matchType === 'verified' ? 'fallback' : baseEntry.matchType,
        matchType: baseEntry.matchType === 'verified' ? 'variant' : 'fallback',
        baseId: baseEntry.id,
      };
    }
  }

  const slug = id.replace(/\s+/g, '_');
  return {
    category: 'item',
    rawId: id,
    friendlyName: id,
    src: itemsManifest.fallbackIcon,
    remoteSrc: `${PALWORLD_DB_ORIGIN}/items/T_itemicon_${slug}.png`,
    status: 'missing',
    matchType: 'missing',
  };
}

export function getCategoryFallback(category: 'pal' | 'npc' | 'item'): string {
  if (category === 'npc') return npcsManifest.fallbackIcon;
  if (category === 'item') return itemsManifest.fallbackIcon;
  return palsManifest.fallbackIcon;
}

export interface MissingManifestReport {
  pals: string[];
  npcs: string[];
  items: string[];
  fallbackPals: string[];
  fallbackItems: string[];
  totalMissing: number;
}

/**
 * Scan the currently loaded WorldSaveState against the complete versioned manifests.
 * Raw IDs are NEVER dropped or rewritten — any unmapped ID is surfaced here for inspection.
 */
export function scanWorldManifestGaps(world: WorldSaveState | null): MissingManifestReport {
  const pals = new Set<string>();
  const npcs = new Set<string>();
  const items = new Set<string>();
  const fallbackPals = new Set<string>();
  const fallbackItems = new Set<string>();

  if (!world) {
    return { pals: [], npcs: [], items: [], fallbackPals: [], fallbackItems: [], totalMissing: 0 };
  }

  for (const pal of world.pals) {
    const res = resolveEntityAsset(pal.entityId);
    if (res.status === 'missing') {
      if (res.category === 'npc') npcs.add(pal.entityId);
      else pals.add(pal.entityId);
    } else if (res.status === 'fallback' && res.category === 'pal') {
      fallbackPals.add(pal.entityId);
    }
  }

  const checkItem = (id: string | undefined | null) => {
    if (!id) return;
    const res = resolveItemAsset(id);
    if (res.status === 'missing') items.add(id);
    else if (res.status === 'fallback') fallbackItems.add(id);
  };

  for (const player of world.players) {
    for (const slot of player.inventory) checkItem(slot.itemId);
    for (const slot of player.keyItems) checkItem(slot.itemId);
    for (const w of player.equipment.weapons) checkItem(w);
    for (const a of player.equipment.accessories) checkItem(a);
    for (const f of player.equipment.food) checkItem(f?.itemId);
    checkItem(player.equipment.head);
    checkItem(player.equipment.body);
    checkItem(player.equipment.shield);
    checkItem(player.equipment.glider);
    checkItem(player.equipment.sphereModule);
  }

  const palsArr = Array.from(pals).sort();
  const npcsArr = Array.from(npcs).sort();
  const itemsArr = Array.from(items).sort();
  return {
    pals: palsArr,
    npcs: npcsArr,
    items: itemsArr,
    fallbackPals: Array.from(fallbackPals).sort(),
    fallbackItems: Array.from(fallbackItems).sort(),
    totalMissing: palsArr.length + npcsArr.length + itemsArr.length,
  };
}
