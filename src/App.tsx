import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Info, ShieldCheck, X } from 'lucide-react';
import { getEntityMeta, WORK_META } from './assets/entities';
import { AppShell } from './components/AppShell';
import {
  DiffPreviewModal,
  MissingManifestBanner,
  SaveDiagnosticsPanel,
} from './components/CatalogIntegrityUI';
import { scanWorldManifestGaps } from './utils/assetResolver';
import { computeWorldDiff, generateFreshGuid } from './utils/saveDiff';
import {
  NoSaveLoadedView,
  PlatformSelectView,
  SaveLoadingView,
} from './components/EntryScreens';
import { SettingsView } from './components/ExtraViews';
import { PalDetailEditor } from './components/PalDetailEditor';
import { EffigiesTab } from './components/PlayerTabs/EffigiesTab';
import { LoadoutTab } from './components/PlayerTabs/LoadoutTab';
import { PalboxTab } from './components/PlayerTabs/PalboxTab';
import { TechnologiesTab } from './components/PlayerTabs/TechnologiesTab';
import { GlobalPalStorageView } from './components/StorageViews';
import {
  ACTIVE_SKILL_PRESETS,
  BASE_SQUAD_PRESETS,
  getEntitiesForGrantCategory,
  getPalXpForLevel,
  LUCKY_PASSIVE_ID,
  MAX_LEVEL,
  MAX_WORK_SUITABILITY,
  PASSIVE_PRESETS,
  PLAYER_STAT_PRESETS,
  resolveActiveSkills,
  resolvePassivesWithLucky,
} from './data/palworldData';
import {
  exportGlobalStorageSav,
  getSaveHealth,
  importGlobalStorageSav,
  loadSaveFolder,
  resolveDownloadUrl,
  saveWorldChanges,
  uploadSaveFiles,
} from './api/saveApi';
import type {
  ActiveSkillPreset,
  AppSection,
  BaseScopedApplyOptions,
  BulkEditOptions,
  BulkGrantCategory,
  BulkGrantOptions,
  PalInstance,
  PassivePreset,
  PlayerEditorTab,
  PlayerProfile,
  PlayerStatPreset,
  SaveDiagnostic,
  SaveDiagnostics,
  SaveHealthStatus,
  SavePlatform,
  SupportedLocale,
  WorkKey,
  WorldBackupBundle,
  WorldSaveState,
} from './types/palstudio';

const SAVE_KEY = 'palstudio_v15_world';
const THEME_KEY = 'palstudio_v15_theme';
const PLAYER_PRESETS_KEY = 'palstudio_v15_player_presets';
const PASSIVE_PRESETS_KEY = 'palstudio_v15_passive_presets';
const ACTIVE_PRESETS_KEY = 'palstudio_v15_active_presets';
const MAX_HISTORY = 25;

interface HistorySnapshot {
  world: WorldSaveState | null;
  playerPresets: PlayerStatPreset[];
  passivePresets: PassivePreset[];
  activePresets: ActiveSkillPreset[];
}

function loadTheme(): 'dark' | 'light' {
  try {
    const t = window.localStorage.getItem(THEME_KEY);
    if (t === 'light' || t === 'dark') return t;
  } catch {
    // ignore
  }
  return 'dark';
}

function normalizeWorldState(raw: WorldSaveState): WorldSaveState {
  const pals = Array.isArray(raw.pals) ? raw.pals : [];
  const players = Array.isArray(raw.players) ? raw.players : [];
  const guilds = Array.isArray(raw.guilds) ? raw.guilds : [];
  return {
    ...raw,
    players,
    pals,
    guilds,
    upsCollections: Array.isArray(raw.upsCollections) ? raw.upsCollections : [],
    palboxCapacity: raw.palboxCapacity ?? Math.max(480, pals.filter((p) => p.container === 'palbox').length),
  };
}

function isStaleSampleWorld(candidate: WorldSaveState | null | undefined): boolean {
  if (!candidate) return false;
  const sp = (candidate.savePath || '').toLowerCase();
  const wn = (candidate.worldName || '').toLowerCase();
  return sp === 'sample-world.json' || wn === 'sample-world.json' || sp.includes('sample-world');
}

function loadCachedWorld(): WorldSaveState | null {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorldSaveState;
    if (isStaleSampleWorld(parsed)) {
      window.localStorage.removeItem(SAVE_KEY);
      return null;
    }
    if (parsed && Array.isArray(parsed.players) && Array.isArray(parsed.pals)) {
      return normalizeWorldState(parsed);
    }
  } catch {
    // ignore
  }
  return null;
}

function loadPlayerPresets(): PlayerStatPreset[] {
  try {
    const raw = window.localStorage.getItem(PLAYER_PRESETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PlayerStatPreset[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return PLAYER_STAT_PRESETS;
}

function loadPassivePresets(): PassivePreset[] {
  try {
    const raw = window.localStorage.getItem(PASSIVE_PRESETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PassivePreset[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return PASSIVE_PRESETS;
}

function loadActivePresets(): ActiveSkillPreset[] {
  try {
    const raw = window.localStorage.getItem(ACTIVE_PRESETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ActiveSkillPreset[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return ACTIVE_SKILL_PRESETS;
}

const EDITOR_TABS: { id: PlayerEditorTab; label: string }[] = [
  { id: 'loadout', label: 'Loadout' },
  { id: 'technologies', label: 'Technologies' },
  { id: 'palbox', label: 'Palbox' },
  { id: 'effigies', label: 'Effigies' },
];

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadTheme());
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const [selectedPlatform, setSelectedPlatform] = useState<SavePlatform>('steam');
  const [saveHealth, setSaveHealth] = useState<SaveHealthStatus | null>(null);
  const [loadDiagnostic, setLoadDiagnostic] = useState<SaveDiagnostic | null>(null);

  const [world, setWorld] = useState<WorldSaveState | null>(() => loadCachedWorld());
  const [baselineWorld, setBaselineWorld] = useState<WorldSaveState | null>(() => loadCachedWorld());
  const [playerPresets, setPlayerPresets] = useState<PlayerStatPreset[]>(() => loadPlayerPresets());
  const [passivePresets, setPassivePresets] = useState<PassivePreset[]>(() => loadPassivePresets());
  const [activePresets, setActivePresets] = useState<ActiveSkillPreset[]>(() => loadActivePresets());

  const snapshotRef = useRef<HistorySnapshot>({
    world,
    playerPresets,
    passivePresets,
    activePresets,
  });

  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);
  const [activeSection, setActiveSection] = useState<AppSection>(() =>
    loadCachedWorld() ? 'editor' : 'home',
  );
  const [editorTab, setEditorTab] = useState<PlayerEditorTab>('loadout');
  const [activePlayerId, setActivePlayerId] = useState<string>(
    () => loadCachedWorld()?.players[0]?.id ?? 'player-1',
  );
  const [selectedPalUid, setSelectedPalUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('Parsing .sav files via Python bridge…');
  const [diffOpen, setDiffOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  const worldDiff = useMemo(() => computeWorldDiff(baselineWorld, world), [baselineWorld, world]);
  const manifestReport = useMemo(() => scanWorldManifestGaps(world), [world]);
  const unsaved = world ? worldDiff.count : 0;

  useEffect(() => {
    snapshotRef.current = { world, playerPresets, passivePresets, activePresets };
  }, [world, playerPresets, passivePresets, activePresets]);

  useEffect(() => {
    void getSaveHealth().then((data) => setSaveHealth(data));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      if (world) window.localStorage.setItem(SAVE_KEY, JSON.stringify(world));
      else window.localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
  }, [world]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PLAYER_PRESETS_KEY, JSON.stringify(playerPresets));
    } catch {
      // ignore
    }
  }, [playerPresets]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PASSIVE_PRESETS_KEY, JSON.stringify(passivePresets));
    } catch {
      // ignore
    }
  }, [passivePresets]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_PRESETS_KEY, JSON.stringify(activePresets));
    } catch {
      // ignore
    }
  }, [activePresets]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const commitState = useCallback(
    (updater: (curr: HistorySnapshot) => HistorySnapshot) => {
      const prev = snapshotRef.current;
      const next = updater(prev);
      snapshotRef.current = next;
      setWorld(next.world);
      setPlayerPresets(next.playerPresets);
      setPassivePresets(next.passivePresets);
      setActivePresets(next.activePresets);
      setUndoStack((hist) => [...hist.slice(-(MAX_HISTORY - 1)), prev]);
      setRedoStack([]);
    },
    [],
  );

  const mutateWorld = useCallback(
    (fn: (prev: WorldSaveState) => WorldSaveState) => {
      if (!snapshotRef.current.world) return;
      commitState((curr) => ({
        ...curr,
        world: curr.world ? fn(curr.world) : curr.world,
      }));
    },
    [commitState],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    const current = snapshotRef.current;
    snapshotRef.current = previous;
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), current]);
    setWorld(previous.world);
    setPlayerPresets(previous.playerPresets);
    setPassivePresets(previous.passivePresets);
    setActivePresets(previous.activePresets);
    notify('Undid last change.');
  }, [undoStack, notify]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const current = snapshotRef.current;
    snapshotRef.current = next;
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), current]);
    setWorld(next.world);
    setPlayerPresets(next.playerPresets);
    setPassivePresets(next.passivePresets);
    setActivePresets(next.activePresets);
    notify('Redid change.');
  }, [redoStack, notify]);

  /* Global Ctrl+Z / Ctrl+Y / Cmd+Shift+Z shortcuts */
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((k === 'y' && !e.shiftKey) || (k === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  function activateLoadedWorld(loaded: WorldSaveState, section: AppSection = 'editor') {
    const normalized = normalizeWorldState(loaded);
    snapshotRef.current = { ...snapshotRef.current, world: normalized };
    setWorld(normalized);
    setBaselineWorld(normalized);
    setUndoStack([]);
    setRedoStack([]);
    setActivePlayerId(normalized.players[0]?.id ?? 'player-1');
    setSelectedPalUid(null);
    setLoadDiagnostic(null);
    setActiveSection(section);
    setEditorTab('loadout');
  }

  async function handleOpenFolder(folderPath: string, platform: SavePlatform) {
    setLoadDiagnostic(null);
    setLoadingLabel(`Backing up & opening ${folderPath}…`);
    setLoading(true);
    try {
      const data = await loadSaveFolder(folderPath, platform);
      if (!data.ok) {
        setLoadDiagnostic({
          code: data.code,
          message: data.error,
          details: data.details,
        });
        return;
      }
      activateLoadedWorld({
        ...data.world,
        backupPath: data.backupPath,
        hasDps: data.hasDps ?? data.world.hasDps,
        dpsFiles: data.dpsFiles ?? data.world.dpsFiles,
        hasGlobalStorage: data.hasGlobalStorage ?? data.world.hasGlobalStorage,
        diagnostics: data.diagnostics ?? data.world.diagnostics,
        saveOrigin: 'folder',
        sessionId: data.sessionId ?? null,
      });
      notify(
        data.backupPath
          ? `Loaded save (backup: ${data.backupPath}).`
          : `Loaded save from ${folderPath}.`,
      );
    } catch {
      setLoadDiagnostic({
        code: 'NETWORK_ERROR',
        message: 'Save server unreachable while opening folder.',
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleUploadSaveFiles(files: File[], platform: SavePlatform) {
    setLoadDiagnostic(null);
    setLoadingLabel(`Backing up & parsing ${files.length} save file${files.length === 1 ? '' : 's'}…`);
    setLoading(true);
    try {
      const data = await uploadSaveFiles(files, platform);
      if (!data.ok) {
        setLoadDiagnostic({
          code: data.code,
          message: data.error,
          details: data.details,
        });
        return;
      }
      const isStandaloneGps = Boolean(data.world.players.length === 0 || (!data.sessionId && data.world.gpsSessionId));
      activateLoadedWorld(
        {
          ...data.world,
          backupPath: data.backupPath,
          hasDps: data.hasDps ?? data.world.hasDps,
          dpsFiles: data.dpsFiles ?? data.world.dpsFiles,
          hasGlobalStorage: data.hasGlobalStorage ?? data.world.hasGlobalStorage,
          diagnostics: data.diagnostics ?? data.world.diagnostics,
          saveOrigin: 'upload',
          sessionId: data.sessionId ?? null,
        },
        isStandaloneGps ? 'gps' : 'editor',
      );
      notify(
        `Loaded ${data.world.worldName || files[0].name} (${data.world.pals.length} Pals)${data.backupPath ? ` · Backup saved` : ''}.`,
      );
    } catch {
      setLoadDiagnostic({
        code: 'NETWORK_ERROR',
        message: 'Save upload failed while contacting backend server.',
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveChanges() {
    if (!world) return;
    setDiffOpen(false);
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(world));
      window.localStorage.setItem(PLAYER_PRESETS_KEY, JSON.stringify(playerPresets));
      window.localStorage.setItem(PASSIVE_PRESETS_KEY, JSON.stringify(passivePresets));
      window.localStorage.setItem(ACTIVE_PRESETS_KEY, JSON.stringify(activePresets));
    } catch {
      // ignore
    }

    if (world.sessionId) {
      setLoadingLabel('Writing patched .sav files & creating backup…');
      setLoading(true);
      try {
        const data = await saveWorldChanges(world.sessionId, world);
        if (!data.ok) {
          notify(data.error || 'Failed writing .sav changes.');
          return;
        }
        const savedSnapshot = data.backupPath ? { ...world, backupPath: data.backupPath } : world;
        setWorld(savedSnapshot);
        setBaselineWorld(savedSnapshot);
        if (data.downloadUrl) {
          try {
            const dlRes = await fetch(resolveDownloadUrl(data.downloadUrl));
            if (!dlRes.ok) {
              const errData = await dlRes.json().catch(() => null);
              notify(errData?.error || `Failed downloading save archive (HTTP ${dlRes.status}).`);
            } else {
              const blob = await dlRes.blob();
              const blobUrl = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = blobUrl;
              a.download = 'palworld-edited-save.zip';
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
              notify(
                `Patched .sav files ready (backup: ${data.backupPath ?? 'created'}) — downloaded ZIP archive.`,
              );
            }
          } catch (dlErr) {
            notify(`Saved changes, but browser failed downloading ZIP: ${dlErr instanceof Error ? dlErr.message : String(dlErr)}`);
          }
        } else {
          notify(
            `Saved changes to .sav folder (backup: ${data.backupPath ?? `${data.backups?.length ?? 0} .bak created`}).`,
          );
        }
      } catch {
        notify('Saved to local cache, but failed contacting .sav write bridge.');
      } finally {
        setLoading(false);
      }
      return;
    }

    setBaselineWorld(world);
    notify('Saved workspace changes. Use Export JSON or open a .sav folder to write game files.');
  }

  function handleExportBackupJson() {
    if (!world) return;
    const bundle: WorldBackupBundle = {
      version: 1,
      exportedAt: new Date().toISOString(),
      world,
      playerPresets,
      passivePresets,
      activePresets,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = (world.worldName || 'palworld-backup')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-');
    a.download = `${safeName}-backup.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Exported full JSON world & preset backup.');
  }

  function handleImportBackupJson(rawText: string) {
    try {
      const parsed = JSON.parse(rawText) as Partial<WorldBackupBundle> & Partial<WorldSaveState>;
      const rawWorld =
        parsed.world && Array.isArray(parsed.world.players) && Array.isArray(parsed.world.pals)
          ? parsed.world
          : Array.isArray(parsed.players) && Array.isArray(parsed.pals)
            ? (parsed as WorldSaveState)
            : null;
      if (!rawWorld) {
        notify('Invalid backup JSON: missing world players or pals.');
        return;
      }
      const nextWorld = normalizeWorldState({ ...rawWorld, saveOrigin: rawWorld.saveOrigin ?? 'backup' });
      commitState((curr) => ({
        world: nextWorld,
        playerPresets:
          Array.isArray(parsed.playerPresets) && parsed.playerPresets.length > 0
            ? parsed.playerPresets
            : curr.playerPresets,
        passivePresets:
          Array.isArray(parsed.passivePresets) && parsed.passivePresets.length > 0
            ? parsed.passivePresets
            : curr.passivePresets,
        activePresets:
          Array.isArray(parsed.activePresets) && parsed.activePresets.length > 0
            ? parsed.activePresets
            : curr.activePresets,
      }));
      setActivePlayerId(nextWorld.players[0]?.id ?? 'player-1');
      setSelectedPalUid(null);
      setLoadDiagnostic(null);
      setActiveSection(nextWorld.players.length > 0 ? 'editor' : 'gps');
      notify(`Restored backup: ${nextWorld.worldName || 'World Save'}.`);
    } catch {
      notify('Could not parse JSON backup file.');
    }
  }

  async function handleImportGlobalStorage(opts: {
    file?: File;
    filePath?: string;
    mode: 'merge' | 'replace';
  }) {
    try {
      let importedRaw: PalInstance[] = [];
      let sourceLabel = opts.file?.name ?? opts.filePath ?? 'GlobalPalStorage';

      let gpsSessionId: string | null = null;
      let importedDiagnostics: SaveDiagnostics | undefined;
      if (opts.file && opts.file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(await opts.file.text());
        const arr = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.pals)
            ? parsed.pals
            : Array.isArray(parsed?.world?.pals)
              ? parsed.world.pals.filter((p: PalInstance) => p.container === 'global')
              : null;
        if (!arr) {
          notify('JSON file does not contain Global Pal Storage entries.');
          return;
        }
        importedRaw = arr;
      } else {
        const data = await importGlobalStorageSav({ file: opts.file, filePath: opts.filePath });
        if (!data.ok) {
          notify(data.error || 'Failed importing Global Pal Storage.');
          return;
        }
        importedRaw = data.pals;
        if (data.source) sourceLabel = data.source;
        if (data.gpsSessionId) gpsSessionId = data.gpsSessionId;
        if (data.diagnostics) importedDiagnostics = data.diagnostics;
      }

      const now = Date.now();
      const seenImportUids = new Set(
        (snapshotRef.current.world?.pals ?? [])
          .filter((p) => opts.mode === 'merge' || p.container !== 'global')
          .map((p) => p.uid),
      );
      const normalizedImported: PalInstance[] = importedRaw.map((p, idx) => {
        const candidateUid = p.uid && !seenImportUids.has(p.uid) ? p.uid : `gps-import-${now}-${idx}-${p.uid || idx}`;
        seenImportUids.add(candidateUid);
        return {
          ...p,
          uid: candidateUid,
          container: 'global',
          baseIndex: undefined,
          slotIndex: typeof p.slotIndex === 'number' ? p.slotIndex : idx,
          ivs: { ...(p.ivs ?? { hp: 50, attack: 50, defense: 50 }) },
          souls: { ...(p.souls ?? { hp: 0, attack: 0, defense: 0, workSpeed: 0 }) },
          activeSkills: [...(p.activeSkills ?? [])],
          learnedSkills: [...(p.learnedSkills ?? [])],
          passives: [...(p.passives ?? [])],
          workOverrides: { ...(p.workOverrides ?? {}) },
          upsCollectionIds: [...(p.upsCollectionIds ?? [])],
          isImported: true,
        };
      });

      if (!snapshotRef.current.world) {
        const shellWorld: WorldSaveState = {
          platform: selectedPlatform,
          savePath: sourceLabel,
          globalStoragePath: opts.filePath ?? null,
          saveOrigin: 'backup',
          sessionId: null,
          gpsSessionId,
          worldName: 'Global Pal Storage',
          worldDay: 1,
          predatesEffigyTypes: false,
          players: [],
          pals: normalizedImported,
          guilds: [],
          upsCollections: [],
          palboxCapacity: Math.max(960, normalizedImported.length + 60),
          diagnostics: importedDiagnostics,
        };
        activateLoadedWorld(shellWorld, 'gps');
        notify(`Imported ${normalizedImported.length} Pals into Global Pal Storage.`);
        return;
      }

      mutateWorld((prev) => {
        const existingGlobal = prev.pals.filter((p) => p.container === 'global');
        const otherPals = prev.pals.filter((p) => p.container !== 'global');
        const nextGlobal =
          opts.mode === 'replace'
            ? normalizedImported
            : [
                ...existingGlobal,
                ...normalizedImported.map((p, i) => ({
                  ...p,
                  slotIndex: existingGlobal.length + i,
                })),
              ];
        const nextDiag: SaveDiagnostics | undefined = prev.diagnostics
          ? {
              ...prev.diagnostics,
              files: importedDiagnostics?.files
                ? [
                    ...prev.diagnostics.files.filter(
                      (f) => f.relativePath.toLowerCase() !== 'globalpalstorage.sav',
                    ),
                    ...importedDiagnostics.files.map((f) => ({
                      ...f,
                      relativePath: 'GlobalPalStorage.sav',
                    })),
                  ]
                : prev.diagnostics.files,
              counts: {
                ...prev.diagnostics.counts,
                globalPals: nextGlobal.length,
              },
              warnings: importedDiagnostics?.warnings?.length
                ? Array.from(new Set([...prev.diagnostics.warnings, ...importedDiagnostics.warnings]))
                : prev.diagnostics.warnings,
            }
          : importedDiagnostics;
        return {
          ...prev,
          globalStoragePath: opts.filePath ?? prev.globalStoragePath,
          gpsSessionId: gpsSessionId ?? prev.gpsSessionId,
          hasGlobalStorage: true,
          diagnostics: nextDiag,
          pals: [...otherPals, ...nextGlobal],
        };
      });
      notify(
        `${opts.mode === 'replace' ? 'Replaced' : 'Merged'} ${normalizedImported.length} Pals from ${sourceLabel}.`,
      );
    } catch {
      notify('Failed importing Global Pal Storage.');
    }
  }

  async function handleExportGlobalStorageSav() {
    if (!world) return;
    const globalPals = world.pals.filter((p) => p.container === 'global');
    try {
      const res = await exportGlobalStorageSav({
        sessionId: world.sessionId,
        gpsSessionId: world.gpsSessionId,
        targetPath: world.globalStoragePath ?? undefined,
        pals: globalPals,
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        notify(err.error || 'Failed exporting GlobalPalStorage.sav.');
        return;
      }
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const data = (await res.json()) as { writtenPath?: string };
        notify(`Updated ${data.writtenPath ?? 'GlobalPalStorage.sav'} with backup.`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'GlobalPalStorage.sav';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify(`Exported ${globalPals.length} Pals to GlobalPalStorage.sav.`);
    } catch {
      notify('Failed exporting GlobalPalStorage.sav.');
    }
  }

  function handleExportGlobalStorageJson() {
    if (!world) return;
    const globalPals = world.pals.filter((p) => p.container === 'global');
    const blob = new Blob([JSON.stringify({ version: 1, pals: globalPals }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'GlobalPalStorage.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify(`Exported ${globalPals.length} Pals to GlobalPalStorage.json.`);
  }

  function handleCloseSave() {
    snapshotRef.current = { ...snapshotRef.current, world: null };
    setWorld(null);
    setBaselineWorld(null);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedPalUid(null);
    setActiveSection('home');
    notify('Closed active save.');
  }

  function handleChangePlayerPresets(next: PlayerStatPreset[]) {
    commitState((curr) => ({ ...curr, playerPresets: next }));
  }

  function handleUpsertPassivePreset(preset: PassivePreset) {
    commitState((curr) => {
      const exists = curr.passivePresets.some((p) => p.id === preset.id);
      return {
        ...curr,
        passivePresets: exists
          ? curr.passivePresets.map((p) => (p.id === preset.id ? preset : p))
          : [...curr.passivePresets, preset],
      };
    });
  }

  function handleDeletePassivePreset(id: string) {
    commitState((curr) => ({
      ...curr,
      passivePresets: curr.passivePresets.filter((p) => p.id !== id),
    }));
  }

  function handleResetPassivePresets() {
    commitState((curr) => ({ ...curr, passivePresets: PASSIVE_PRESETS }));
    notify('Default passive skill presets restored.');
  }

  function handleUpsertActivePreset(preset: ActiveSkillPreset) {
    commitState((curr) => {
      const exists = curr.activePresets.some((p) => p.id === preset.id);
      return {
        ...curr,
        activePresets: exists
          ? curr.activePresets.map((p) => (p.id === preset.id ? preset : p))
          : [...curr.activePresets, preset],
      };
    });
  }

  function handleDeleteActivePreset(id: string) {
    commitState((curr) => ({
      ...curr,
      activePresets: curr.activePresets.filter((p) => p.id !== id),
    }));
  }

  function handleResetActivePresets() {
    commitState((curr) => ({ ...curr, activePresets: ACTIVE_SKILL_PRESETS }));
    notify('Default active skill presets restored.');
  }

  function handleUpdatePlayer(nextPlayer: PlayerProfile) {
    mutateWorld((prev) => ({
      ...prev,
      players: prev.players.map((p) => (p.id === nextPlayer.id ? nextPlayer : p)),
    }));
  }

  function handleUpdatePal(nextPal: PalInstance) {
    mutateWorld((prev) => ({
      ...prev,
      pals: prev.pals.map((p) => (p.uid === nextPal.uid ? nextPal : p)),
    }));
  }

  function handleClonePal(source: PalInstance) {
    if (!world) return;
    const occupied = new Set(
      world.pals.filter((p) => p.container === 'palbox').map((p) => p.slotIndex),
    );
    let nextSlot = 0;
    while (occupied.has(nextSlot)) nextSlot++;

    const cloned: PalInstance = {
      ...source,
      uid: generateFreshGuid(),
      nickname: `${source.nickname} Copy`,
      container: 'palbox',
      baseIndex: undefined,
      slotIndex: nextSlot,
      ivs: { ...source.ivs },
      souls: { ...source.souls },
      activeSkills: [...source.activeSkills],
      learnedSkills: [...source.learnedSkills],
      passives: [...source.passives],
      workOverrides: { ...source.workOverrides },
      upsCollectionIds: [...source.upsCollectionIds],
    };
    mutateWorld((prev) => ({ ...prev, pals: [...prev.pals, cloned] }));
    setSelectedPalUid(cloned.uid);
    notify(`Cloned ${cloned.nickname}`);
  }

  function handleDeletePal(uid: string) {
    mutateWorld((prev) => ({ ...prev, pals: prev.pals.filter((p) => p.uid !== uid) }));
    notify('Removed Pal from save.');
  }

  function handleAddPal(
    entityId: string,
    nickname: string,
    slotIndex: number | null,
    targetCfg?: { container: 'palbox' | 'base'; baseIndex?: number },
  ) {
    if (!world) return;
    const container = targetCfg?.container ?? 'palbox';
    const baseIndex = container === 'base' ? (targetCfg?.baseIndex ?? 1) : undefined;
    const meta = getEntityMeta(entityId);

    const occupied = new Set(
      world.pals
        .filter((p) =>
          container === 'base'
            ? p.container === 'base' && (p.baseIndex ?? 1) === baseIndex
            : p.container === container,
        )
        .map((p) => p.slotIndex),
    );

    const maxSlotCap = container === 'base' ? 20 : Number.MAX_SAFE_INTEGER;
    let target = slotIndex;
    if (target === null || occupied.has(target) || target >= maxSlotCap) {
      target = 0;
      while (occupied.has(target) && target < maxSlotCap) target++;
    }
    if (target >= maxSlotCap) {
      notify(`Base #${baseIndex} is full (20/20). Recall a worker or use another base.`);
      return;
    }

    const level = container === 'base' ? 50 : 1;
    const maxHp = Math.round(480 + level * 42 * ((meta.scaling.hp || 90) / 90));
    const created: PalInstance = {
      uid: generateFreshGuid(),
      entityId,
      nickname: nickname || meta.name,
      level,
      xp: getPalXpForLevel(level),
      rank: 0,
      gender: 'Female',
      isAlpha: false,
      isLucky: false,
      isPredator: meta.isPredator,
      hp: maxHp,
      maxHp,
      hunger: 100,
      san: 100,
      friendship: 25,
      slotIndex: target,
      container,
      baseIndex,
      ownerPlayerId: activePlayerId,
      ivs: { hp: 50, attack: 50, defense: 50 },
      souls: { hp: 0, attack: 0, defense: 0, workSpeed: 0 },
      activeSkills: [],
      learnedSkills: [],
      passives: [],
      workOverrides: {},
      upsCollectionIds: [],
    };
    mutateWorld((prev) => ({ ...prev, pals: [...prev.pals, created] }));
    notify(
      container === 'base'
        ? `Deployed ${created.nickname} to Base #${baseIndex} slot #${target + 1}.`
        : `Added ${created.nickname} to Palbox slot #${target + 1}.`,
    );
  }

  function applyMaxWorkOverrides(
    entityId: string,
    existing: Partial<Record<WorkKey, number>>,
  ): Partial<Record<WorkKey, number>> {
    const meta = getEntityMeta(entityId);
    const nextOverrides: Partial<Record<WorkKey, number>> = { ...existing };
    let assignedAny = false;
    for (const w of WORK_META) {
      const cur = nextOverrides[w.key] ?? meta.work[w.key] ?? 0;
      if (cur > 0) {
        nextOverrides[w.key] = MAX_WORK_SUITABILITY;
        assignedAny = true;
      }
    }
    if (!assignedAny) {
      nextOverrides.Handiwork = MAX_WORK_SUITABILITY;
      nextOverrides.Transporting = MAX_WORK_SUITABILITY;
    }
    return nextOverrides;
  }

  function handleBulkGrant(category: BulkGrantCategory, options: BulkGrantOptions) {
    if (!world) return;
    const pool = getEntitiesForGrantCategory(category);
    const existingCount = world.pals.filter((p) => p.container === 'palbox').length;
    const neededCapacity = Math.max(world.palboxCapacity, existingCount + pool.length);
    const occupied = new Set(
      world.pals.filter((p) => p.container === 'palbox').map((p) => p.slotIndex),
    );
    let cursor = 0;
    const now = Date.now();
    const { passives } = resolvePassivesWithLucky(
      options.passivePresetId,
      options.lucky && options.includeLuckyPassive,
      passivePresets,
    );

    const batch: PalInstance[] = pool.map((entry, idx) => {
      while (occupied.has(cursor)) cursor++;
      occupied.add(cursor);

      const level = options.maxLevel ? MAX_LEVEL : 50;
      const maxHp = Math.round(520 + level * 48 * ((entry.scaling.hp || 90) / 90));
      const activeSkills = resolveActiveSkills(
        options.activeSkillPresetId,
        entry.elements,
        activePresets,
      );
      const workOverrides = options.maxWork ? applyMaxWorkOverrides(entry.id, {}) : {};

      return {
        uid: `bulk-${now}-${idx}-${cursor}`,
        entityId: entry.id,
        nickname: entry.name,
        level,
        xp: getPalXpForLevel(level),
        rank: options.maxLevel ? 4 : 0,
        gender: cursor % 2 === 0 ? 'Male' : 'Female',
        isAlpha: options.forceAlpha || entry.isBoss || entry.isTowerBoss,
        isLucky: options.lucky,
        isPredator: entry.isPredator,
        isAwakened: options.awakened,
        isOilRig: entry.isOilRig,
        isSummon: entry.isSummon,
        hp: maxHp,
        maxHp,
        hunger: 100,
        san: 100,
        friendship: options.maxBond ? 100 : 50,
        slotIndex: cursor,
        container: 'palbox',
        ownerPlayerId: activePlayerId,
        ivs: options.maxLevel
          ? { hp: 100, attack: 100, defense: 100 }
          : { hp: 70, attack: 70, defense: 70 },
        souls: options.maxLevel
          ? { hp: 20, attack: 20, defense: 20, workSpeed: 20 }
          : { hp: 0, attack: 0, defense: 0, workSpeed: 0 },
        activeSkills,
        learnedSkills: [...activeSkills],
        passives: [...passives],
        workOverrides,
        upsCollectionIds: [],
      };
    });

    mutateWorld((prev) => ({
      ...prev,
      palboxCapacity: Math.max(prev.palboxCapacity, neededCapacity),
      pals: [...prev.pals, ...batch],
    }));
    notify(`Granted ${batch.length} entities into Palbox.`);
  }

  function handleBulkEdit(uids: string[], options: BulkEditOptions) {
    if (!world || uids.length === 0) return;
    const idSet = new Set(uids);
    mutateWorld((prev) => ({
      ...prev,
      pals: prev.pals.map((pal) => {
        if (!idSet.has(pal.uid)) return pal;
        const meta = getEntityMeta(pal.entityId);
        const nextAwakened =
          options.setAwakened === 'keep' ? Boolean(pal.isAwakened) : options.setAwakened === 'on';
        const nextAlpha =
          options.setAlpha === 'keep' ? pal.isAlpha : options.setAlpha === 'on';
        const nextLucky =
          options.setLucky === 'keep' ? pal.isLucky : options.setLucky === 'on';

        let nextPassives = [...pal.passives];
        if (options.applyPassives && options.passivePresetId) {
          nextPassives = resolvePassivesWithLucky(
            options.passivePresetId,
            nextLucky && options.includeLuckyPassive,
            passivePresets,
          ).passives;
        } else if (options.setLucky === 'on' && options.includeLuckyPassive) {
          if (!nextPassives.includes(LUCKY_PASSIVE_ID)) {
            nextPassives =
              nextPassives.length < 4
                ? [...nextPassives, LUCKY_PASSIVE_ID]
                : [...nextPassives.slice(0, 3), LUCKY_PASSIVE_ID];
          }
        }

        let nextActive = [...pal.activeSkills];
        let nextLearned = [...pal.learnedSkills];
        if (options.applyActiveSkills && options.activeSkillPresetId) {
          nextActive = resolveActiveSkills(
            options.activeSkillPresetId,
            meta.elements,
            activePresets,
          );
          nextLearned = Array.from(new Set([...nextLearned, ...nextActive]));
        }

        const nextLevel = options.maxLevel ? MAX_LEVEL : pal.level;
        const nextMaxHp = options.maxLevel
          ? Math.round(520 + MAX_LEVEL * 48 * ((meta.scaling.hp || 90) / 90))
          : pal.maxHp;

        const nextWorkOverrides = options.maxWork
          ? applyMaxWorkOverrides(pal.entityId, pal.workOverrides)
          : pal.workOverrides;

        return {
          ...pal,
          isAwakened: nextAwakened,
          isAlpha: nextAlpha,
          isLucky: nextLucky,
          passives: nextPassives,
          activeSkills: nextActive,
          learnedSkills: nextLearned,
          level: nextLevel,
          xp: options.maxLevel ? getPalXpForLevel(MAX_LEVEL) : pal.xp,
          rank: options.maxLevel ? 4 : pal.rank,
          maxHp: nextMaxHp,
          hp: options.maxLevel ? nextMaxHp : pal.hp,
          friendship: options.maxBond ? 100 : pal.friendship,
          ivs: options.maxLevel ? { hp: 100, attack: 100, defense: 100 } : pal.ivs,
          souls: options.maxLevel
            ? { hp: 20, attack: 20, defense: 20, workSpeed: 20 }
            : pal.souls,
          workOverrides: nextWorkOverrides,
        };
      }),
    }));
    notify(`Updated ${uids.length} selected Pal${uids.length === 1 ? '' : 's'}.`);
  }

  function handleTransferPals(
    uids: string[],
    target: 'party' | 'palbox' | 'base' | 'global' | 'dimension',
    mode: 'copy' | 'move',
    baseIndex = 1,
  ) {
    if (!world || uids.length === 0) return;
    const idSet = new Set(uids);
    let transferredCount = 0;
    let swappedLabel = false;

    mutateWorld((prev) => {
      const sources = prev.pals.filter((p) => idSet.has(p.uid));
      if (sources.length === 0) return prev;

      const capLimit = target === 'party' ? 5 : target === 'base' ? 20 : Number.MAX_SAFE_INTEGER;
      const isInTarget = (p: PalInstance) =>
        target === 'base'
          ? p.container === 'base' && (p.baseIndex ?? 1) === baseIndex
          : p.container === target;

      const targetExisting = prev.pals.filter(isInTarget);
      const occupied = new Set(targetExisting.map((p) => p.slotIndex));
      const openSlots: number[] = [];
      for (let s = 0; s < Math.min(capLimit, 5000); s++) {
        if (!occupied.has(s)) openSlots.push(s);
        if (openSlots.length >= sources.length) break;
      }

      let displacedPal: PalInstance | null = null;
      if (
        (target === 'party' || target === 'base') &&
        openSlots.length === 0 &&
        sources.length === 1 &&
        !isInTarget(sources[0])
      ) {
        const victim = targetExisting[targetExisting.length - 1];
        if (victim) {
          const palboxOcc = new Set(
            prev.pals.filter((p) => p.container === 'palbox').map((p) => p.slotIndex),
          );
          let freeSlot = 0;
          while (palboxOcc.has(freeSlot)) freeSlot++;
          displacedPal = {
            ...victim,
            container: 'palbox',
            baseIndex: undefined,
            slotIndex: freeSlot,
          };
          openSlots.push(victim.slotIndex);
          swappedLabel = true;
        }
      }

      const nextOccupied = new Set(occupied);
      if (displacedPal) nextOccupied.delete(displacedPal.slotIndex);

      const takeFreeSlot = (): number | null => {
        let s = 0;
        while (nextOccupied.has(s) && s < capLimit) s++;
        if (s >= capLimit) return null;
        nextOccupied.add(s);
        return s;
      };

      if (mode === 'move') {
        const movedMap = new Map<string, PalInstance>();
        for (const src of sources) {
          if (isInTarget(src)) continue;
          const slot = takeFreeSlot();
          if (slot === null) break;
          movedMap.set(src.uid, {
            ...src,
            container: target,
            baseIndex: target === 'base' ? baseIndex : undefined,
            slotIndex: slot,
          });
          transferredCount++;
        }
        const nextPals = prev.pals.map((p) => {
          if (displacedPal && p.uid === displacedPal.uid) return displacedPal;
          return movedMap.get(p.uid) ?? p;
        });
        const palboxCount = nextPals.filter((p) => p.container === 'palbox').length;
        return {
          ...prev,
          palboxCapacity:
            target === 'palbox' ? Math.max(prev.palboxCapacity, palboxCount) : prev.palboxCapacity,
          pals: nextPals,
        };
      }

      const clones: PalInstance[] = [];
      for (let idx = 0; idx < sources.length; idx++) {
        const src = sources[idx];
        const slot = takeFreeSlot();
        if (slot === null) break;
        clones.push({
          ...src,
          uid: generateFreshGuid(),
          container: target,
          baseIndex: target === 'base' ? baseIndex : undefined,
          slotIndex: slot,
          ownerPlayerId: activePlayerId,
          ivs: { ...src.ivs },
          souls: { ...src.souls },
          activeSkills: [...src.activeSkills],
          learnedSkills: [...src.learnedSkills],
          passives: [...src.passives],
          workOverrides: { ...src.workOverrides },
          upsCollectionIds: [...(src.upsCollectionIds ?? [])],
        });
        transferredCount++;
      }

      const nextPals = [
        ...prev.pals.map((p) => (displacedPal && p.uid === displacedPal.uid ? displacedPal : p)),
        ...clones,
      ];
      const palboxCount = nextPals.filter((p) => p.container === 'palbox').length;
      return {
        ...prev,
        palboxCapacity:
          target === 'palbox' ? Math.max(prev.palboxCapacity, palboxCount) : prev.palboxCapacity,
        pals: nextPals,
      };
    });

    const targetLabel =
      target === 'party'
        ? 'Party'
        : target === 'palbox'
          ? 'Palbox'
          : target === 'base'
            ? `Base #${baseIndex}`
            : target === 'global'
              ? 'Global Pal Storage'
              : 'Dimension Pal Storage';

    if (transferredCount > 0) {
      const verb = mode === 'move' ? 'Moved' : 'Copied';
      notify(
        `${verb} ${transferredCount} Pal${transferredCount === 1 ? '' : 's'} to ${targetLabel}${
          swappedLabel ? ' (swapped overflow worker back to Palbox)' : '.'
        }`,
      );
    } else {
      notify(`${targetLabel} has no open slots remaining.`);
    }
  }

  function handleDeployBaseSquad(
    baseIndex: number,
    squadId: string,
    passivePresetId: string,
    toggles: Pick<BaseScopedApplyOptions, 'setLucky' | 'setAlpha' | 'setAwakened' | 'maxLevel' | 'maxWork'>,
  ) {
    if (!world) return;
    const squad = BASE_SQUAD_PRESETS.find((s) => s.id === squadId);
    if (!squad) return;
    const isLucky = toggles.setLucky === 'on';
    const isAlpha = toggles.setAlpha === 'on';
    const isAwakened = toggles.setAwakened === 'on';
    const { passives } = resolvePassivesWithLucky(passivePresetId, isLucky, passivePresets);
    const now = Date.now();

    mutateWorld((prev) => {
      const palboxOcc = new Set(
        prev.pals.filter((p) => p.container === 'palbox').map((p) => p.slotIndex),
      );
      let nextPalboxSlot = 0;
      const recalled = prev.pals.map((p) => {
        if (p.container === 'base' && (p.baseIndex ?? 1) === baseIndex) {
          while (palboxOcc.has(nextPalboxSlot)) nextPalboxSlot++;
          palboxOcc.add(nextPalboxSlot);
          return {
            ...p,
            container: 'palbox' as const,
            baseIndex: undefined,
            slotIndex: nextPalboxSlot,
          };
        }
        return p;
      });

      const deployed: PalInstance[] = squad.entityIds.slice(0, 20).map((entityId, idx) => {
        const meta = getEntityMeta(entityId);
        const level = toggles.maxLevel ? MAX_LEVEL : 50;
        const maxHp = Math.round(520 + level * 48 * ((meta.scaling.hp || 90) / 90));
        const workOverrides = toggles.maxWork ? applyMaxWorkOverrides(entityId, {}) : {};

        return {
          uid: `squad-${baseIndex}-${now}-${idx}`,
          entityId,
          nickname: meta.name,
          level,
          xp: getPalXpForLevel(level),
          rank: toggles.maxLevel ? 4 : 0,
          gender: idx % 2 === 0 ? 'Male' : 'Female',
          isAlpha,
          isLucky,
          isAwakened,
          hp: maxHp,
          maxHp,
          hunger: 100,
          san: 100,
          friendship: 100,
          slotIndex: idx,
          container: 'base',
          baseIndex,
          ownerPlayerId: activePlayerId,
          ivs: toggles.maxLevel
            ? { hp: 100, attack: 100, defense: 100 }
            : { hp: 85, attack: 80, defense: 85 },
          souls: toggles.maxLevel
            ? { hp: 20, attack: 20, defense: 20, workSpeed: 20 }
            : { hp: 5, attack: 5, defense: 5, workSpeed: 20 },
          activeSkills: resolveActiveSkills('element_match', meta.elements, activePresets),
          learnedSkills: [],
          passives: [...passives],
          workOverrides,
          upsCollectionIds: [],
        };
      });

      const nextPals = [...recalled, ...deployed];
      const palboxTotal = nextPals.filter((p) => p.container === 'palbox').length;
      return {
        ...prev,
        palboxCapacity: Math.max(prev.palboxCapacity, palboxTotal),
        pals: nextPals,
      };
    });

    notify(`Deployed ${squad.name} (${squad.entityIds.length} workers) to Base #${baseIndex}.`);
  }

  function handleApplyBasePresetAndToggles(options: BaseScopedApplyOptions) {
    if (!world) return;
    let updatedCount = 0;

    mutateWorld((prev) => ({
      ...prev,
      pals: prev.pals.map((pal) => {
        if (pal.container !== 'base' || (pal.baseIndex ?? 1) !== options.baseIndex) return pal;
        updatedCount++;
        const meta = getEntityMeta(pal.entityId);
        const nextLucky = options.setLucky === 'keep' ? pal.isLucky : options.setLucky === 'on';
        const nextAlpha = options.setAlpha === 'keep' ? pal.isAlpha : options.setAlpha === 'on';
        const nextAwakened =
          options.setAwakened === 'keep' ? Boolean(pal.isAwakened) : options.setAwakened === 'on';

        const nextPassives = options.passivePresetId
          ? resolvePassivesWithLucky(options.passivePresetId, nextLucky, passivePresets).passives
          : [...pal.passives];

        const nextLevel = options.maxLevel ? MAX_LEVEL : pal.level;
        const nextMaxHp = options.maxLevel
          ? Math.round(520 + MAX_LEVEL * 48 * ((meta.scaling.hp || 90) / 90))
          : pal.maxHp;
        const nextWorkOverrides = options.maxWork
          ? applyMaxWorkOverrides(pal.entityId, pal.workOverrides)
          : pal.workOverrides;

        return {
          ...pal,
          isLucky: nextLucky,
          isAlpha: nextAlpha,
          isAwakened: nextAwakened,
          level: nextLevel,
          xp: options.maxLevel ? getPalXpForLevel(MAX_LEVEL) : pal.xp,
          rank: options.maxLevel ? 4 : pal.rank,
          maxHp: nextMaxHp,
          hp: nextMaxHp,
          hunger: 100,
          san: 100,
          friendship: options.maxLevel ? 100 : pal.friendship,
          passives: nextPassives,
          ivs: options.maxLevel ? { hp: 100, attack: 100, defense: 100 } : pal.ivs,
          souls: options.maxLevel
            ? { hp: 20, attack: 20, defense: 20, workSpeed: 20 }
            : { ...pal.souls, workSpeed: 20 },
          workOverrides: nextWorkOverrides,
        };
      }),
    }));

    if (updatedCount > 0) {
      notify(`Applied Base preset & toggles to ${updatedCount} workers in Base #${options.baseIndex}.`);
    }
  }

  function handleMaxAllBaseWorkers(
    baseIndex: number,
    toggles: Pick<BaseScopedApplyOptions, 'setLucky' | 'setAlpha' | 'setAwakened'>,
  ) {
    if (!world) return;
    let updatedCount = 0;

    mutateWorld((prev) => ({
      ...prev,
      pals: prev.pals.map((pal) => {
        if (pal.container !== 'base' || (pal.baseIndex ?? 1) !== baseIndex) return pal;
        updatedCount++;
        const meta = getEntityMeta(pal.entityId);
        const maxHp = Math.round(520 + MAX_LEVEL * 48 * ((meta.scaling.hp || 90) / 90));
        return {
          ...pal,
          level: MAX_LEVEL,
          xp: getPalXpForLevel(MAX_LEVEL),
          rank: 4,
          isLucky: toggles.setLucky === 'keep' ? pal.isLucky : toggles.setLucky === 'on',
          isAlpha: toggles.setAlpha === 'keep' ? pal.isAlpha : toggles.setAlpha === 'on',
          isAwakened:
            toggles.setAwakened === 'keep'
              ? Boolean(pal.isAwakened)
              : toggles.setAwakened === 'on',
          maxHp,
          hp: maxHp,
          hunger: 100,
          san: 100,
          friendship: 100,
          ivs: { hp: 100, attack: 100, defense: 100 },
          souls: { hp: 20, attack: 20, defense: 20, workSpeed: 20 },
          workOverrides: applyMaxWorkOverrides(pal.entityId, pal.workOverrides),
        };
      }),
    }));

    if (updatedCount > 0) {
      notify(
        `Maxed all ${updatedCount} workers in Base #${baseIndex} (Lv. 80 · Work Lv. 10 · 4★ · IV 100 · +20 Souls).`,
      );
    }
  }

  function handleToggleBaseWorkerFlag(
    uid: string,
    flag: 'lucky' | 'alpha' | 'awakened' | 'max_work' | 'heal',
  ) {
    mutateWorld((prev) => ({
      ...prev,
      pals: prev.pals.map((pal) => {
        if (pal.uid !== uid) return pal;
        if (flag === 'lucky') {
          const nextLucky = !pal.isLucky;
          let nextPassives = pal.passives;
          if (nextLucky) {
            if (!pal.passives.includes(LUCKY_PASSIVE_ID) && pal.passives.length < 4) {
              nextPassives = [...pal.passives, LUCKY_PASSIVE_ID];
            }
          } else {
            nextPassives = pal.passives.filter((id) => id !== LUCKY_PASSIVE_ID);
          }
          return { ...pal, isLucky: nextLucky, passives: nextPassives };
        }
        if (flag === 'alpha') return { ...pal, isAlpha: !pal.isAlpha };
        if (flag === 'awakened') return { ...pal, isAwakened: !pal.isAwakened };
        if (flag === 'max_work') {
          return { ...pal, workOverrides: applyMaxWorkOverrides(pal.entityId, pal.workOverrides) };
        }
        return { ...pal, hp: pal.maxHp, hunger: 100, san: 100 };
      }),
    }));
  }

  function handleExpandPalbox(extraSlots = 600) {
    mutateWorld((prev) => ({
      ...prev,
      palboxCapacity: prev.palboxCapacity + extraSlots,
    }));
    notify(`Expanded Palbox by +${extraSlots} slots.`);
  }

  function handleBulkHeal(uids: string[]) {
    const set = new Set(uids);
    mutateWorld((prev) => ({
      ...prev,
      pals: prev.pals.map((p) => (set.has(p.uid) ? { ...p, hp: p.maxHp, hunger: 100, san: 100 } : p)),
    }));
    notify(`Restored ${uids.length} selected Pals.`);
  }

  function handleBulkDelete(uids: string[]) {
    const set = new Set(uids);
    mutateWorld((prev) => ({
      ...prev,
      pals: prev.pals.filter((p) => !set.has(p.uid)),
    }));
    notify(`Removed ${uids.length} selected Pals.`);
  }

  const activePlayer =
    world?.players.find((p) => p.id === activePlayerId) ?? world?.players[0];
  const selectedPal = world?.pals.find((p) => p.uid === selectedPalUid) ?? null;

  const needsSave = activeSection === 'editor' || activeSection === 'gps';

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={(sec) => {
        setActiveSection(sec);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
      savePath={world?.savePath ?? null}
      unsavedChanges={unsaved}
      onSaveChanges={() => setDiffOpen(true)}
      canUndo={undoStack.length > 0}
      canRedo={redoStack.length > 0}
      onUndo={handleUndo}
      onRedo={handleRedo}
      theme={theme}
      onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      locale={locale}
      onChangeLocale={setLocale}
      onOpenAbout={() => setAboutOpen(true)}
    >
      {world && activeSection !== 'home' && <MissingManifestBanner report={manifestReport} />}
      {world && activeSection !== 'home' && <SaveDiagnosticsPanel diagnostics={world.diagnostics} />}
      {loading ? (
        <SaveLoadingView label={loadingLabel} />
      ) : activeSection === 'home' ? (
        <PlatformSelectView
          selectedPlatform={selectedPlatform}
          onChangePlatform={setSelectedPlatform}
          onOpenFolder={(folderPath, plat) => void handleOpenFolder(folderPath, plat)}
          onUploadSaveFiles={(files, plat) => void handleUploadSaveFiles(files, plat)}
          onImportBackupJson={handleImportBackupJson}
          onDismissDiagnostic={() => setLoadDiagnostic(null)}
          saveHealth={saveHealth}
          loadDiagnostic={loadDiagnostic}
        />
      ) : activeSection === 'settings' ? (
        <SettingsView
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          locale={locale}
          onChangeLocale={setLocale}
          hasWorld={Boolean(world)}
          saveHealth={saveHealth}
          onExportBackupJson={handleExportBackupJson}
          onImportBackupJson={handleImportBackupJson}
          onCloseSave={handleCloseSave}
        />
      ) : !world && needsSave ? (
        <NoSaveLoadedView
          onOpenPlatformSelect={() => setActiveSection('home')}
          onImportBackupJson={handleImportBackupJson}
        />
      ) : activeSection === 'gps' && world ? (
        <GlobalPalStorageView
          pals={world.pals}
          bases={world.guilds[0]?.bases ?? []}
          hasLinkedGpsSav={Boolean(world.globalStoragePath)}
          onSelectPal={(uid) => setSelectedPalUid(uid)}
          onTransferPals={handleTransferPals}
          onBulkDelete={handleBulkDelete}
          onImportGlobalStorage={handleImportGlobalStorage}
          onExportGlobalStorageSav={handleExportGlobalStorageSav}
          onExportGlobalStorageJson={handleExportGlobalStorageJson}
        />
      ) : world && activePlayer ? (
        <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6">
          <div className="mb-4 flex flex-wrap items-center gap-4 border-b border-slate-200 pb-3 dark:border-[#222838]">
            <select
              aria-label="Select player"
              value={activePlayer.id}
              onChange={(e) => setActivePlayerId(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 dark:border-[#2c3448] dark:bg-[#131722] dark:text-white"
            >
              {world.players.map((pl) => {
                const count = world.pals.filter((p) => p.ownerPlayerId === pl.id).length;
                return (
                  <option key={pl.id} value={pl.id}>
                    {pl.name} ({count} pals)
                  </option>
                );
              })}
            </select>

            <nav aria-label="Player editor tabs" className="flex flex-wrap items-center gap-4 text-sm font-medium">
              {EDITOR_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEditorTab(t.id)}
                  className={`relative pb-1 transition-colors ${
                    editorTab === t.id
                      ? 'text-slate-900 dark:text-white after:absolute after:-bottom-[13px] after:left-0 after:right-0 after:h-[2px] after:bg-blue-500'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          </div>

          {editorTab === 'loadout' && (
            <LoadoutTab
              player={activePlayer}
              onUpdatePlayer={handleUpdatePlayer}
              playerPresets={playerPresets}
              onChangePlayerPresets={handleChangePlayerPresets}
              onNotify={notify}
            />
          )}
          {editorTab === 'technologies' && (
            <TechnologiesTab player={activePlayer} onUpdatePlayer={handleUpdatePlayer} />
          )}
          {editorTab === 'palbox' && (
            <PalboxTab
              pals={world.pals}
              palboxCapacity={world.palboxCapacity}
              bases={world.guilds[0]?.bases ?? []}
              passivePresets={passivePresets}
              activePresets={activePresets}
              onUpsertPassivePreset={handleUpsertPassivePreset}
              onDeletePassivePreset={handleDeletePassivePreset}
              onResetPassivePresets={handleResetPassivePresets}
              onUpsertActivePreset={handleUpsertActivePreset}
              onDeleteActivePreset={handleDeleteActivePreset}
              onResetActivePresets={handleResetActivePresets}
              onSelectPal={(uid) => setSelectedPalUid(uid)}
              onAddPal={handleAddPal}
              onBulkGrant={handleBulkGrant}
              onBulkEdit={handleBulkEdit}
              onExpandPalbox={() => handleExpandPalbox(600)}
              onTransferPals={handleTransferPals}
              onDeployBaseSquad={handleDeployBaseSquad}
              onApplyBasePresetAndToggles={handleApplyBasePresetAndToggles}
              onMaxAllBaseWorkers={handleMaxAllBaseWorkers}
              onToggleBaseWorkerFlag={handleToggleBaseWorkerFlag}
              onBulkHeal={handleBulkHeal}
              onBulkDelete={handleBulkDelete}
            />
          )}
          {editorTab === 'effigies' && (
            <EffigiesTab
              player={activePlayer}
              predatesEffigyTypes={world.predatesEffigyTypes}
              onUpdatePlayer={handleUpdatePlayer}
              onNotify={notify}
            />
          )}
        </div>
      ) : (
        <NoSaveLoadedView
          onOpenPlatformSelect={() => setActiveSection('home')}
          onImportBackupJson={handleImportBackupJson}
        />
      )}

      {/* Full 3-column Pal Detail Editor */}
      <PalDetailEditor
        pal={selectedPal}
        passivePresets={passivePresets}
        activePresets={activePresets}
        onUpsertPassivePreset={handleUpsertPassivePreset}
        onDeletePassivePreset={handleDeletePassivePreset}
        onResetPassivePresets={handleResetPassivePresets}
        onUpsertActivePreset={handleUpsertActivePreset}
        onDeleteActivePreset={handleDeleteActivePreset}
        onResetActivePresets={handleResetActivePresets}
        onClose={() => setSelectedPalUid(null)}
        onUpdate={handleUpdatePal}
        onClone={handleClonePal}
        onMoveContainer={(uid, target, baseIndex) =>
          handleTransferPals([uid], target, 'move', baseIndex)
        }
        onDelete={handleDeletePal}
      />

      {/* About Modal */}
      {aboutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close"
            onClick={() => setAboutOpen(false)}
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
          />
          <div className="animate-modal-in relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#2a3142] dark:bg-[#11151e]">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <Info className="h-4.5 w-4.5 text-blue-500" />
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  About PalStudio
                </h2>
              </div>
              <button type="button" onClick={() => setAboutOpen(false)} className="rounded p-1 text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <p>
                Palworld v1.1 Save Editor supporting direct folder &amp; upload editing of{' '}
                <code className="font-mono">Level.sav</code>,{' '}
                <code className="font-mono">Players/*.sav</code>, and{' '}
                <code className="font-mono">GlobalPalStorage.sav</code> up to Level 80 and Work
                Suitability Lv. 10.
              </p>
              <p className="flex items-start gap-1.5 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Game data &amp; icon attributions in{' '}
                  <code className="font-mono">public/assets/THIRD_PARTY_NOTICES.md</code>.
                </span>
              </p>
            </div>
          </div>
        </div>
      )}

      <DiffPreviewModal
        open={diffOpen && Boolean(world)}
        diff={worldDiff}
        saving={loading}
        saveLabel={world?.savePath ?? world?.worldName ?? 'Active Save'}
        sessionId={world?.sessionId ?? undefined}
        onCancel={() => setDiffOpen(false)}
        onConfirm={() => void handleSaveChanges()}
      />

      {/* Confirmation Toast */}
      {toast && (
        <div
          role="status"
          className="animate-modal-in fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-white px-4 py-2.5 text-xs font-medium text-slate-900 shadow-xl dark:border-emerald-400/35 dark:bg-[#131722] dark:text-white"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          <span>{toast}</span>
        </div>
      )}
    </AppShell>
  );
}
