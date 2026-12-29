import { useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  ArrowUpDown,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  FolderPlus,
  Home,
  LayoutGrid,
  List,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BADGE_ICONS, getEntityMeta, PASSIVE_MAP } from '../assets/entities';
import type { GuildInfo, PalElement, PalInstance, UpsCollection } from '../types/palstudio';
import { resolveEntityAsset } from '../utils/assetResolver';
import { AssetStatusBadge } from './CatalogIntegrityUI';
import { ElementIcon, EntitySprite } from './Sprites';

type StorageSortKey =
  | 'slot'
  | 'level_desc'
  | 'level_asc'
  | 'paldeck'
  | 'name'
  | 'rank_desc'
  | 'special';

/* ── Global Pal Storage (GPS) & Dimension Pal Storage ────────── */
interface GpsViewProps {
  pals: PalInstance[];
  bases?: GuildInfo['bases'];
  hasLinkedGpsSav?: boolean;
  onSelectPal: (uid: string) => void;
  onTransferPals: (
    uids: string[],
    target: 'palbox' | 'base' | 'global' | 'dimension',
    mode: 'copy' | 'move',
    baseIndex?: number,
  ) => void;
  onBulkDelete: (uids: string[]) => void;
  onImportGlobalStorage: (opts: {
    file?: File;
    filePath?: string;
    mode: 'merge' | 'replace';
  }) => Promise<void> | void;
  onExportGlobalStorageSav: () => Promise<void> | void;
  onExportGlobalStorageJson: () => void;
}

const ALL_ELEMENTS: PalElement[] = [
  'Dark',
  'Dragon',
  'Ground',
  'Electric',
  'Fire',
  'Ice',
  'Grass',
  'Neutral',
  'Water',
];

function getPaginationTokens(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = new Set<number>([1, total, current - 1, current, current + 1]);
  const sorted = Array.from(pages)
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);

  const tokens: (number | 'ellipsis')[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) {
      tokens.push('ellipsis');
    }
    tokens.push(sorted[i]);
  }
  return tokens;
}

export function GlobalPalStorageView({
  pals,
  bases = [],
  hasLinkedGpsSav = false,
  onSelectPal,
  onTransferPals,
  onBulkDelete,
  onImportGlobalStorage,
  onExportGlobalStorageSav,
  onExportGlobalStorageJson,
}: GpsViewProps) {
  const [storageTab, setStorageTab] = useState<'global' | 'dimension'>('global');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [filterEl, setFilterEl] = useState<string>('All');
  const [sortBy, setSortBy] = useState<StorageSortKey>('slot');
  const [transferMode, setTransferMode] = useState<'copy' | 'move'>('copy');
  const [targetBaseIndex, setTargetBaseIndex] = useState<number>(1);
  const [showFilter, setShowFilter] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [gpsImportMode, setGpsImportMode] = useState<'merge' | 'replace'>('merge');
  const [gpsPathInput, setGpsPathInput] = useState('');
  const gpsFileRef = useRef<HTMLInputElement>(null);
  const pageSize = 24;

  const globalPals = useMemo(() => pals.filter((p) => p.container === 'global'), [pals]);
  const dimensionPals = useMemo(() => pals.filter((p) => p.container === 'dimension'), [pals]);
  const activePool = storageTab === 'global' ? globalPals : dimensionPals;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = activePool.filter((p) => {
      const m = getEntityMeta(p.entityId);
      if (filterEl !== 'All' && !m.elements.includes(filterEl as PalElement)) {
        return false;
      }
      if (!q) return true;
      const matchesPassive = p.passives.some((pid) =>
        (PASSIVE_MAP[pid]?.name ?? pid).toLowerCase().includes(q),
      );
      return (
        p.nickname.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.paldeckId.toLowerCase().includes(q) ||
        matchesPassive
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      const ma = getEntityMeta(a.entityId);
      const mb = getEntityMeta(b.entityId);
      switch (sortBy) {
        case 'level_desc':
          return b.level - a.level || b.rank - a.rank || a.slotIndex - b.slotIndex;
        case 'level_asc':
          return a.level - b.level || a.slotIndex - b.slotIndex;
        case 'paldeck':
          return ma.deckNum - mb.deckNum || ma.name.localeCompare(mb.name);
        case 'name':
          return (a.nickname || ma.name).localeCompare(b.nickname || mb.name);
        case 'rank_desc':
          return b.rank - a.rank || b.level - a.level;
        case 'special': {
          const score = (p: PalInstance) =>
            (p.isAwakened ? 8 : 0) +
            (p.isAlpha ? 4 : 0) +
            (p.isLucky ? 2 : 0) +
            p.rank;
          return score(b) - score(a) || b.level - a.level;
        }
        case 'slot':
        default:
          return a.slotIndex - b.slotIndex;
      }
    });
    return sorted;
  }, [activePool, filterEl, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const pageTokens = getPaginationTokens(safePage, totalPages);

  const selectedList = useMemo(
    () => filtered.filter((p) => selectedUids.has(p.uid)).map((p) => p.uid),
    [filtered, selectedUids],
  );
  const allFilteredSelected = filtered.length > 0 && selectedList.length === filtered.length;

  function toggleUid(uid: string) {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }

  function handleSelectAllToggle() {
    if (allFilteredSelected) {
      setSelectedUids(new Set());
    } else {
      setSelectedUids(new Set(filtered.map((p) => p.uid)));
    }
  }

  const exportTargets = selectedList.length > 0 ? selectedList : filtered.map((p) => p.uid);
  const actionVerb = transferMode === 'move' ? 'Move' : 'Copy';

  function runTransfer(target: 'palbox' | 'base' | 'global' | 'dimension', baseIndex?: number) {
    if (exportTargets.length === 0) return;
    onTransferPals(exportTargets, target, transferMode, baseIndex);
    if (transferMode === 'move') {
      setSelectedUids(new Set());
    }
  }

  const stats = useMemo(() => {
    const elements: Record<string, number> = {};
    for (const el of ALL_ELEMENTS) elements[el] = 0;
    let alpha = 0, lucky = 0, awakened = 0, imported = 0, human = 0, predator = 0, oilRig = 0, summon = 0;
    let minLv = 999, maxLv = 0, sumLv = 0;

    for (const p of activePool) {
      const m = getEntityMeta(p.entityId);
      for (const el of m.elements) elements[el] = (elements[el] ?? 0) + 1;
      if (p.isAlpha) alpha++;
      if (p.isLucky) lucky++;
      if (p.isAwakened) awakened++;
      if (p.isImported) imported++;
      if (m.kind !== 'pal') human++;
      if (p.isPredator) predator++;
      if (p.isOilRig) oilRig++;
      if (p.isSummon) summon++;
      minLv = Math.min(minLv, p.level);
      maxLv = Math.max(maxLv, p.level);
      sumLv += p.level;
    }

    return {
      elements,
      alpha,
      lucky,
      awakened,
      imported,
      human,
      predator,
      oilRig,
      summon,
      minLv: activePool.length ? minLv : 0,
      maxLv: activePool.length ? maxLv : 0,
      avgLv: activePool.length ? (sumLv / activePool.length).toFixed(1) : '0.0',
    };
  }, [activePool]);

  const baseChoices = bases.length > 0 ? bases.map((_, i) => i + 1) : [1, 2, 3];

  return (
    <div className="mx-auto grid max-w-[1440px] gap-5 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_270px]">
      {/* Main grid */}
      <div className="min-w-0">
        {/* Global Pal Storage Import / Export Bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 dark:border-[#232938] dark:bg-[#11151e]/95">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              GlobalPalStorage I/O:
            </span>
            <div
              role="group"
              aria-label="Global Pal Storage import mode"
              className="inline-flex h-7 items-center rounded border border-slate-300 bg-slate-50 p-0.5 dark:border-[#2d3548] dark:bg-[#151924]"
            >
              {(['merge', 'replace'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setGpsImportMode(m)}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase transition-colors ${
                    gpsImportMode === m
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => gpsFileRef.current?.click()}
              className="inline-flex h-7 items-center gap-1.5 rounded bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-500 dark:bg-blue-500"
            >
              <Upload className="h-3 w-3" />
              <span>Import Global Storage (.sav / .json)</span>
            </button>
            <input
              ref={gpsFileRef}
              type="file"
              accept=".sav,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void onImportGlobalStorage({ file, mode: gpsImportMode });
                }
                e.target.value = '';
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!gpsPathInput.trim()) return;
                void onImportGlobalStorage({
                  filePath: gpsPathInput.trim(),
                  mode: gpsImportMode,
                });
              }}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                value={gpsPathInput}
                onChange={(e) => setGpsPathInput(e.target.value)}
                placeholder="Path to GlobalPalStorage.sav…"
                className="h-7 w-44 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2d3548] dark:bg-[#0d1017] dark:text-white"
              />
              <button
                type="submit"
                disabled={!gpsPathInput.trim()}
                className="h-7 rounded border border-slate-300 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-[#2d3548] dark:bg-[#171c28] dark:text-slate-200"
              >
                Load Path
              </button>
            </form>

            <button
              type="button"
              disabled={!hasLinkedGpsSav || globalPals.length === 0}
              onClick={() => void onExportGlobalStorageSav()}
              title={
                hasLinkedGpsSav
                  ? 'Export GlobalPalStorage.sav'
                  : 'Open a folder with GlobalPalStorage.sav or import a GlobalPalStorage.sav first'
              }
              className="inline-flex h-7 items-center gap-1 rounded border border-emerald-500/45 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-40 dark:text-emerald-300"
            >
              <Download className="h-3 w-3" />
              <span>Export .sav</span>
            </button>

            <button
              type="button"
              disabled={globalPals.length === 0}
              onClick={onExportGlobalStorageJson}
              className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-[#2d3548] dark:bg-[#171c28] dark:text-slate-200"
            >
              <Download className="h-3 w-3" />
              <span>Export .json</span>
            </button>
          </div>
        </div>

        {/* Top storage tabs + search/sort bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStorageTab('global');
                setSelectedUids(new Set());
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 font-display text-lg font-bold transition-colors ${
                storageTab === 'global'
                  ? 'bg-blue-600/15 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Global Pal Storage ({globalPals.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setStorageTab('dimension');
                setSelectedUids(new Set());
                setPage(1);
              }}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 font-display text-lg font-bold transition-colors ${
                storageTab === 'dimension'
                  ? 'bg-purple-600/15 text-purple-600 dark:bg-purple-500/20 dark:text-purple-300'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Dimension Storage ({dimensionPals.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, #ID, passive…"
                className="h-8 w-48 rounded-md border border-slate-300 bg-white pl-8 pr-7 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2d3548] dark:bg-[#141823] dark:text-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Sort */}
            <label className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-[#2d3548] dark:bg-[#141823]">
              <ArrowUpDown className="h-3 w-3 text-slate-400" />
              <select
                aria-label="Sort Pals"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as StorageSortKey);
                  setPage(1);
                }}
                className="bg-transparent text-xs font-medium text-slate-800 focus:outline-none dark:text-slate-200"
              >
                <option value="slot">Slot Order</option>
                <option value="level_desc">Level: High → Low</option>
                <option value="level_asc">Level: Low → High</option>
                <option value="paldeck">Paldeck #</option>
                <option value="name">Name (A → Z)</option>
                <option value="rank_desc">Rank ★</option>
                <option value="special">Alpha / Lucky / Awakened</option>
              </select>
            </label>

            <button
              type="button"
              onClick={() => setShowFilter((o) => !o)}
              className={`inline-flex h-8 items-center gap-1 rounded border px-2.5 text-[11px] font-semibold uppercase whitespace-nowrap shrink-0 ${
                showFilter || filterEl !== 'All'
                  ? 'border-blue-500 bg-blue-500/15 text-blue-500'
                  : 'border-slate-300 bg-white text-slate-700 dark:border-[#2d3548] dark:bg-[#151924] dark:text-slate-200'
              }`}
            >
              <Filter className="h-3 w-3" />
              <span>{filterEl === 'All' ? 'Filter' : filterEl}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex h-8 items-center gap-1 rounded border px-2.5 text-[11px] font-semibold uppercase whitespace-nowrap shrink-0 ${
                viewMode === 'grid'
                  ? 'border-blue-500 bg-blue-500/15 text-blue-500'
                  : 'border-slate-300 dark:border-[#2d3548]'
              }`}
            >
              <LayoutGrid className="h-3 w-3" />
              <span>Grid View</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex h-8 items-center gap-1 rounded border px-2.5 text-[11px] font-semibold uppercase whitespace-nowrap shrink-0 ${
                viewMode === 'list'
                  ? 'border-blue-500 bg-blue-500/15 text-blue-500'
                  : 'border-slate-300 dark:border-[#2d3548]'
              }`}
            >
              <List className="h-3 w-3" />
              <span>List View</span>
            </button>
          </div>
        </div>

        {/* Selection & Transfer Action Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 dark:border-[#232938] dark:bg-[#11151e]/90">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={handleSelectAllToggle}
              className={`inline-flex h-7 items-center gap-1.5 rounded border px-2.5 text-[11px] font-semibold uppercase whitespace-nowrap shrink-0 disabled:opacity-40 ${
                allFilteredSelected
                  ? 'border-blue-500 bg-blue-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2d3548] dark:bg-[#151924] dark:text-slate-200'
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>
                {allFilteredSelected
                  ? `Selected All (${selectedList.length})`
                  : selectedList.length > 0
                    ? `Select All (${selectedList.length}/${filtered.length})`
                    : `Select All (${filtered.length})`}
              </span>
            </button>

            <div
              role="group"
              aria-label="Transfer mode"
              className="inline-flex h-7 items-center rounded border border-slate-300 bg-white p-0.5 dark:border-[#2d3548] dark:bg-[#151924]"
            >
              {(['copy', 'move'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTransferMode(m)}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase whitespace-nowrap transition-colors ${
                    transferMode === m
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={exportTargets.length === 0}
              onClick={() => runTransfer('palbox')}
              className="inline-flex h-7 items-center gap-1.5 rounded bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap shrink-0 dark:bg-blue-500"
            >
              <ArrowRightLeft className="h-3 w-3" />
              <span>
                {actionVerb} {selectedList.length > 0 ? `(${selectedList.length})` : 'All'} → Palbox
              </span>
            </button>

            <div className="inline-flex h-7 items-center overflow-hidden rounded border border-emerald-600/40 bg-emerald-600 text-white">
              <button
                type="button"
                disabled={exportTargets.length === 0}
                onClick={() => runTransfer('base', targetBaseIndex)}
                className="inline-flex h-full items-center gap-1 px-2 text-[11px] font-semibold hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap"
              >
                <Home className="h-3 w-3" />
                <span>
                  {actionVerb} → Base #{targetBaseIndex}
                </span>
              </button>
              <select
                aria-label="Target Base"
                value={targetBaseIndex}
                onChange={(e) => setTargetBaseIndex(Number(e.target.value))}
                className="h-full border-l border-emerald-500 bg-emerald-700 px-1.5 font-mono text-[10px] font-semibold text-white focus:outline-none"
              >
                {baseChoices.map((idx) => (
                  <option key={idx} value={idx}>
                    #{idx}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={exportTargets.length === 0}
              onClick={() => runTransfer(storageTab === 'global' ? 'dimension' : 'global')}
              className="inline-flex h-7 items-center gap-1.5 rounded bg-purple-600 px-2.5 text-[11px] font-semibold text-white hover:bg-purple-500 disabled:opacity-40 whitespace-nowrap shrink-0 dark:bg-purple-500"
            >
              <ArrowRightLeft className="h-3 w-3" />
              <span>
                {actionVerb} {selectedList.length > 0 ? `(${selectedList.length})` : 'All'} →{' '}
                {storageTab === 'global' ? 'Dimension' : 'Global'}
              </span>
            </button>

            {selectedList.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onBulkDelete(selectedList);
                  setSelectedUids(new Set());
                }}
                className="inline-flex h-7 items-center gap-1 rounded border border-rose-500/50 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/20 whitespace-nowrap shrink-0 dark:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete ({selectedList.length})</span>
              </button>
            )}
          </div>
        </div>

        {showFilter && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {['All', ...ALL_ELEMENTS].map((el) => (
              <button
                key={el}
                type="button"
                onClick={() => {
                  setFilterEl(el);
                  setPage(1);
                }}
                className={`rounded-md border px-2.5 py-1 text-xs ${
                  filterEl === el
                    ? 'border-blue-500 bg-blue-500/15 font-semibold text-blue-400'
                    : 'border-slate-300 text-slate-600 dark:border-[#2b3245] dark:text-slate-400'
                }`}
              >
                {el}
              </button>
            ))}
          </div>
        )}

        {pageItems.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-300 py-14 text-center text-sm text-slate-500 dark:border-[#2a3142] dark:text-slate-400">
            {activePool.length === 0
              ? storageTab === 'dimension'
                ? 'Dimension Pal Storage is empty. Select Pals in Palbox or Global Pal Storage and transfer them here.'
                : 'Global Pal Storage is empty. Import a GlobalPalStorage.sav / .json file above or transfer Pals from your Palbox.'
              : 'No Pals match the current search or element filter.'}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6">
            {pageItems.map((p) => {
              const m = getEntityMeta(p.entityId);
              const isSelected = selectedUids.has(p.uid);
              return (
                <div
                  key={p.uid}
                  className={`relative flex flex-col items-center rounded-lg border p-2.5 transition-colors ${
                    isSelected
                      ? 'border-blue-500 bg-blue-500/12 ring-1 ring-blue-500/40'
                      : 'border-slate-200 bg-white/90 hover:border-blue-500/70 dark:border-[#232938] dark:bg-[#11151e]/90 dark:hover:border-blue-400/70'
                  }`}
                >
                  <div className="flex w-full items-center justify-between text-[10px]">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Select ${p.nickname || m.name}`}
                        onClick={() => toggleUid(p.uid)}
                        className={`flex h-4 w-4 items-center justify-center rounded border transition-colors ${
                          isSelected
                            ? 'border-blue-500 bg-blue-600 text-white'
                            : 'border-slate-300 bg-white/70 text-transparent dark:border-[#343c52] dark:bg-[#171c28]'
                        }`}
                      >
                        <Check className="h-2.5 w-2.5" />
                      </button>
                      {p.isAlpha && <img src={BADGE_ICONS.alpha} alt="" className="h-3 w-3" />}
                      {p.isLucky && <img src={BADGE_ICONS.lucky} alt="" className="h-3 w-3" />}
                    </div>
                    <div className="flex items-center gap-1">
                      {p.rank > 0 && (
                        <span className="font-mono text-[9px] tabular-nums text-amber-400">
                          {p.rank}★
                        </span>
                      )}
                      <span className={p.gender === 'Male' ? 'text-sky-400' : 'text-pink-400'}>
                        {p.gender === 'Male' ? '♂' : '♀'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectPal(p.uid)}
                    className="flex w-full flex-col items-center text-center"
                  >
                    <EntitySprite entityId={p.entityId} sizeClass="w-16 h-16 my-1" instance={p} showTooltip />
                    <span className="w-full truncate text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                      {p.nickname || m.name}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                      Lvl {p.level} · {m.paldeckId}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-4 space-y-1.5">
            {pageItems.map((p) => {
              const m = getEntityMeta(p.entityId);
              const isSelected = selectedUids.has(p.uid);
              return (
                <div
                  key={p.uid}
                  className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 ${
                    isSelected
                      ? 'border-blue-500 bg-blue-500/12'
                      : 'border-slate-200 bg-white/90 dark:border-[#232938] dark:bg-[#11151e]/90'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`Select ${p.nickname || m.name}`}
                    onClick={() => toggleUid(p.uid)}
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      isSelected
                        ? 'border-blue-500 bg-blue-600 text-white'
                        : 'border-slate-300 bg-white/70 text-transparent dark:border-[#343c52] dark:bg-[#171c28]'
                    }`}
                  >
                    <Check className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectPal(p.uid)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <EntitySprite entityId={p.entityId} sizeClass="w-10 h-10" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-slate-900 dark:text-white">
                          {p.nickname || m.name}
                        </span>
                        {p.isAlpha && <img src={BADGE_ICONS.alpha} alt="" className="h-3 w-3" />}
                        {p.isLucky && <img src={BADGE_ICONS.lucky} alt="" className="h-3 w-3" />}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] tabular-nums text-slate-500">
                        <span>
                          {m.name} · {p.entityId} · {m.paldeckId}
                          {p.rank > 0 ? ` · ${p.rank}★` : ''}
                        </span>
                        <AssetStatusBadge status={resolveEntityAsset(p.entityId).status} compact />
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {m.elements.map((el) => (
                        <ElementIcon key={el} element={el} sizeClass="w-3.5 h-3.5" />
                      ))}
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      Lvl {p.level}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Compact Windowed Pagination */}
        {totalPages > 1 && (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5 font-mono text-xs tabular-nums">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 disabled:opacity-40 dark:border-[#2c3448]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            {pageTokens.map((tok, i) =>
              tok === 'ellipsis' ? (
                <span key={`el-${i}`} className="px-1.5 text-slate-400">
                  …
                </span>
              ) : (
                <button
                  key={tok}
                  type="button"
                  onClick={() => setPage(tok)}
                  className={`h-8 min-w-8 rounded-full px-2 font-semibold ${
                    safePage === tok
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-[#1c2231]'
                  }`}
                >
                  {tok}
                </button>
              ),
            )}
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 disabled:opacity-40 dark:border-[#2c3448]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Right Analytics Sidebar */}
      <aside className="space-y-4 rounded-xl border border-slate-200 bg-white/95 p-4 dark:border-[#232938] dark:bg-[#11151e]/95">
        <div className="border-b border-slate-200 pb-3 dark:border-[#232938]">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {storageTab === 'global' ? 'Global Pal Storage' : 'Dimension Pal Storage'}
          </div>
          <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {activePool.length}
          </div>
          {filtered.length !== activePool.length && (
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-blue-500">
              {filtered.length} matching filter
            </div>
          )}
        </div>

        <div className="border-b border-slate-200 pb-3 dark:border-[#232938]">
          <h3 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            Elemental Distribution
          </h3>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[11px] tabular-nums">
            {ALL_ELEMENTS.map((el) => (
              <div key={el} className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                  <ElementIcon element={el} sizeClass="w-3.5 h-3.5" />
                  <span>{el}</span>
                </span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {stats.elements[el] ?? 0}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="border-b border-slate-200 pb-3 dark:border-[#232938]">
          <h3 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            Special Categories
          </h3>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
            <div className="flex justify-between"><span>Alpha</span><span className="text-slate-900 dark:text-white">{stats.alpha}</span></div>
            <div className="flex justify-between"><span>Lucky</span><span className="text-slate-900 dark:text-white">{stats.lucky}</span></div>
            <div className="flex justify-between"><span>Awakened</span><span className="text-slate-900 dark:text-white">{stats.awakened}</span></div>
            <div className="flex justify-between"><span>Imported</span><span className="text-slate-900 dark:text-white">{stats.imported}</span></div>
            <div className="flex justify-between"><span>Human</span><span className="text-slate-900 dark:text-white">{stats.human}</span></div>
            <div className="flex justify-between"><span>Predator</span><span className="text-slate-900 dark:text-white">{stats.predator}</span></div>
            <div className="flex justify-between"><span>Oil Rig</span><span className="text-slate-900 dark:text-white">{stats.oilRig}</span></div>
            <div className="flex justify-between"><span>Summons</span><span className="text-slate-900 dark:text-white">{stats.summon}</span></div>
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            Level Distribution
          </h3>
          <div className="space-y-1 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
            <div className="flex justify-between"><span>Avg Level</span><span className="text-slate-900 dark:text-white">{stats.avgLv}</span></div>
            <div className="flex justify-between"><span>Min Level</span><span className="text-slate-900 dark:text-white">{stats.minLv}</span></div>
            <div className="flex justify-between"><span>Max Level</span><span className="text-slate-900 dark:text-white">{stats.maxLv}</span></div>
          </div>
        </div>
      </aside>
    </div>
  );
}

/* ── Universal Pal Storage (UPS) ────────────────────────────── */
interface UpsViewProps {
  pals: PalInstance[];
  collections: UpsCollection[];
  onCreateCollection: (name: string) => void;
  onSelectPal: (uid: string) => void;
}

export function UniversalPalStorageView({
  pals,
  collections,
  onCreateCollection,
  onSelectPal,
}: UpsViewProps) {
  const [activeCol, setActiveCol] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [newName, setNewName] = useState('');
  const [addingCol, setAddingCol] = useState(false);

  const visiblePals = useMemo(() => {
    return pals.filter((p) => {
      if (!showArchived && p.archived) return false;
      if (activeCol === 'all') return true;
      return p.upsCollectionIds.includes(activeCol);
    });
  }, [pals, activeCol, showArchived]);

  const favCols = collections.filter((c) => c.isFavorite);
  const stdCols = collections.filter((c) => !c.isFavorite);

  return (
    <div className="mx-auto grid max-w-[1440px] gap-5 px-4 py-6 sm:px-6 lg:grid-cols-[240px_1fr]">
      <aside className="rounded-xl border border-slate-200 bg-white/95 p-3.5 dark:border-[#232938] dark:bg-[#11151e]/95">
        <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Universal Pal Storage
        </h1>
        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
          {pals.length} pals in storage
        </p>

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            <span>Collections</span>
            <button
              type="button"
              onClick={() => setAddingCol((v) => !v)}
              title="New collection"
              className="rounded p-0.5 hover:bg-slate-200 dark:hover:bg-[#1f2536]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {addingCol && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newName.trim()) return;
                onCreateCollection(newName.trim());
                setNewName('');
                setAddingCol(false);
              }}
              className="mb-2 flex gap-1"
            >
              <input
                type="text"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Collection name"
                className="h-7 min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 text-xs dark:border-[#2d3548] dark:bg-[#0d1017]"
              />
              <button
                type="submit"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-blue-600 text-white"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={() => setActiveCol('all')}
            className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium ${
              activeCol === 'all'
                ? 'bg-purple-600/20 text-purple-700 dark:text-purple-200'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1a2030]'
            }`}
          >
            <span>All Pals</span>
            <span className="font-mono text-[10px] tabular-nums">{pals.length}</span>
          </button>

          <div className="mt-3 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Favorites
          </div>
          <div className="mt-1 space-y-0.5">
            {favCols.map((c) => {
              const count = pals.filter((p) => p.upsCollectionIds.includes(c.id)).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCol(c.id)}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs ${
                    activeCol === c.id
                      ? 'bg-purple-600/20 font-semibold text-purple-700 dark:text-purple-200'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1a2030]'
                  }`}
                >
                  <span className="truncate">{c.name}</span>
                  <span className="flex items-center gap-1 font-mono text-[10px] tabular-nums">
                    <span>{count}</span>
                    <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Collections
          </div>
          <div className="mt-1 space-y-0.5">
            {stdCols.map((c) => {
              const count = pals.filter((p) => p.upsCollectionIds.includes(c.id)).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCol(c.id)}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs ${
                    activeCol === c.id
                      ? 'bg-purple-600/20 font-semibold text-purple-700 dark:text-purple-200'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1a2030]'
                  }`}
                >
                  <span className="truncate">{c.name}</span>
                  <span className="font-mono text-[10px] tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <label className="mt-5 flex cursor-pointer items-center gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-[#232938] dark:text-slate-400">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="rounded border-slate-400"
          />
          <span>Show archived</span>
        </label>
      </aside>

      <div>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {activeCol === 'all' ? 'Pals' : collections.find((c) => c.id === activeCol)?.name ?? 'Pals'}
          </h2>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {visiblePals.length} shown
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 xl:grid-cols-7">
          {visiblePals.map((p) => {
            const m = getEntityMeta(p.entityId);
            return (
              <button
                key={p.uid}
                type="button"
                onClick={() => onSelectPal(p.uid)}
                className="flex flex-col items-center rounded-lg border border-slate-200 bg-white/90 p-2 transition-colors hover:border-purple-500/70 dark:border-[#232938] dark:bg-[#11151e]/90"
              >
                <div className="flex w-full items-center justify-between text-[10px]">
                  <span className="font-mono tabular-nums text-amber-400">
                    {p.rank > 0 ? `${p.rank}★` : ''}
                  </span>
                  <span className={p.gender === 'Male' ? 'text-sky-400' : 'text-pink-400'}>
                    {p.gender === 'Male' ? '♂' : '♀'}
                  </span>
                </div>
                <EntitySprite entityId={p.entityId} sizeClass="w-14 h-14 my-0.5" instance={p} showTooltip />
                <span className="w-full truncate text-center text-[10px] font-medium text-slate-700 dark:text-slate-300">
                  {p.nickname || m.name}
                </span>
                <span className="font-mono text-[9px] tabular-nums text-slate-500">
                  Lvl {p.level}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
