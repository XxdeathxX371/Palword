import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import express from 'express';
import multer from 'multer';

const PORT = 3000;
const BRIDGE_SCRIPT = path.resolve(process.cwd(), 'python', 'palworld_bridge.py');
const TEMP_ROOT = path.join(os.tmpdir(), 'palstudio-sav-sessions');
const BACKUP_ROOT = path.resolve(process.cwd(), 'backend', 'backups');
fs.mkdirSync(TEMP_ROOT, { recursive: true });
fs.mkdirSync(BACKUP_ROOT, { recursive: true });

interface SaveSession {
  id: string;
  origin: 'folder' | 'upload' | 'gps_upload';
  dirPath: string;
  outDirPath: string;
  backupPath?: string;
  globalStoragePath?: string | null;
  createdAt: number;
}

const sessions = new Map<string, SaveSession>();
const gpsUploadPaths = new Map<string, string>();
const ROOT_SAV_NAMES = new Map<string, string>([
  ['level.sav', 'Level.sav'],
  ['levelmeta.sav', 'LevelMeta.sav'],
  ['worldoption.sav', 'WorldOption.sav'],
  ['globalpalstorage.sav', 'GlobalPalStorage.sav'],
  ['localdata.sav', 'LocalData.sav'],
]);

function isBackupPath(relPath: string): boolean {
  return `/${relPath.replace(/\\/g, '/').toLowerCase()}/`.includes('/backup/');
}

function findFileCaseInsensitive(rootDir: string, targetLower: string, maxDepth = 5): string | null {
  if (maxDepth < 0 || !fs.existsSync(rootDir)) return null;
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile() && entry.name.toLowerCase() === targetLower) {
      return path.join(rootDir, entry.name);
    }
  }
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name.toLowerCase() !== 'backup') {
      const found = findFileCaseInsensitive(path.join(rootDir, entry.name), targetLower, maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
}

function normalizeRootSavCasing(dirPath: string): void {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const canonical = ROOT_SAV_NAMES.get(entry.name.toLowerCase());
    if (canonical && entry.name !== canonical) {
      fs.renameSync(path.join(dirPath, entry.name), path.join(dirPath, canonical));
    }
  }
}

function makeTimestamp(): string {
  return new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').replace(/\..+/, '') +
    '-' + String(Date.now() % 1000).padStart(3, '0');
}

function safeBackupLabel(label: string): string {
  const cleaned = label.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
  return cleaned || 'save';
}

function createDirectoryBackup(srcDir: string, label: string): string {
  const dest = path.join(BACKUP_ROOT, `${makeTimestamp()}-${safeBackupLabel(label)}`);
  fs.mkdirSync(dest, { recursive: true });
  if (!fs.existsSync(srcDir)) return dest;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name.toLowerCase() === 'backup') continue;
    const srcPath = path.join(srcDir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.sav')) {
      fs.copyFileSync(srcPath, path.join(dest, entry.name));
    } else if (entry.isDirectory() && entry.name.toLowerCase() === 'players') {
      const playersDest = path.join(dest, 'Players');
      fs.mkdirSync(playersDest, { recursive: true });
      for (const pf of fs.readdirSync(srcPath, { withFileTypes: true })) {
        if (pf.isFile() && pf.name.toLowerCase().endsWith('.sav')) {
          fs.copyFileSync(path.join(srcPath, pf.name), path.join(playersDest, pf.name));
        }
      }
    }
  }
  return dest;
}

function statusForErrorCode(code: unknown): number {
  const str = typeof code === 'string' ? code : 'PARSE_ERROR';
  if (str === 'MISSING_LEVEL_SAV' || str === 'FOLDER_NOT_FOUND' || str === 'MISSING_FILE' || str === 'SESSION_NOT_FOUND') {
    return 404;
  }
  if (str === 'FILE_LOCKED') return 423;
  if (str === 'MISSING_PATH' || str === 'NO_FILES' || str === 'UNSAFE_PATH') return 400;
  return 422;
}

function buildStandaloneGpsWorld(
  gpsPath: string,
  gpsId: string,
  platform: 'steam' | 'xbox',
  pals: unknown[],
  diagnostics?: unknown,
) {
  return {
    worldName: 'GlobalPalStorage.sav',
    worldDay: 1,
    savePath: 'GlobalPalStorage.sav',
    predatesEffigyTypes: false,
    platform,
    saveOrigin: 'upload',
    gpsSessionId: gpsId,
    globalStoragePath: gpsPath,
    hasGlobalStorage: true,
    hasDps: false,
    dpsFiles: [],
    players: [
      {
        id: 'player-1',
        name: 'Global Storage',
        playerUid: '00000000-0000-0000-0000-000000000001',
        guildId: 'guild-1',
        level: 1,
        xp: 0,
        xpNext: 100,
        hp: 500,
        maxHp: 500,
        stamina: 100,
        maxStamina: 100,
        hunger: 100,
        maxHunger: 100,
        stats: {
          hp: 0,
          attack: 0,
          stamina: 0,
          carryWeight: 0,
          workSpeed: 0,
          defense: 0,
          elixirsHp: 0,
          elixirsAtk: 0,
          elixirsStam: 0,
          elixirsWeight: 0,
          elixirsWork: 0,
        },
        techPoints: 0,
        ancientTechPoints: 0,
        lastActive: new Date().toISOString(),
        inventory: [],
        keyItems: [],
        equipment: {
          weapons: [null, null, null, null],
          accessories: [null, null, null, null],
          food: [null, null, null, null, null],
          head: null,
          body: null,
          shield: null,
          glider: null,
          sphereModule: null,
        },
        unlockedTechIds: [],
        effigies: {},
        completedMissionIds: [],
      },
    ],
    pals,
    guilds: [
      {
        id: 'guild-1',
        name: 'Global Storage',
        leaderName: 'Global Storage',
        memberCount: 1,
        bases: [],
      },
    ],
    upsCollections: [],
    palboxCapacity: Math.max(960, pals.length + 60),
    ...(diagnostics ? { diagnostics } : {}),
  };
}

const upload = multer({
  dest: path.join(TEMP_ROOT, '_uploads'),
  limits: { fileSize: 250 * 1024 * 1024, files: 256 },
});

function assertInsideDir(baseDir: string, targetPath: string): string {
  const base = path.resolve(baseDir);
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(base + path.sep)) {
    throw new Error('Unsafe file path rejected.');
  }
  return resolved;
}

function runBridge(args: string[]): Promise<{ ok: boolean; [k: string]: unknown }> {
  return new Promise((resolve) => {
    const pyBin = process.platform === 'win32' ? 'python' : 'python3';
    const child = spawn(pyBin, [BRIDGE_SCRIPT, ...args], {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });

    child.on('error', (err) => {
      resolve({
        ok: false,
        error: `Failed to spawn ${pyBin}: ${err.message}`,
      });
    });

    child.on('close', (code) => {
      if (stderr.trim()) {
        console.log('[bridge]', stderr.trim());
      }
      const trimmed = stdout.trim();
      if (trimmed) {
        const candidates = [trimmed];
        const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('{'));
        if (lines.length > 0) {
          candidates.push(lines[lines.length - 1]);
        }
        for (const candidate of candidates) {
          try {
            const parsed = JSON.parse(candidate) as { ok?: boolean; [k: string]: unknown };
            resolve({ ok: code === 0 && parsed.ok !== false, ...parsed });
            return;
          } catch {
            // try next candidate
          }
        }
      }
      resolve({
        ok: false,
        error: stderr.trim() || trimmed || `Python bridge exited with code ${code}`,
      });
    });
  });
}

function createBackup(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const bakPath = `${filePath}.bak.${stamp}`;
  fs.copyFileSync(filePath, bakPath);
  return bakPath;
}

function validateSafeDirectory(inputPath: string): string {
  const trimmed = inputPath.trim();
  if (!trimmed) {
    throw Object.assign(new Error('Provide a Palworld save folder path.'), { code: 'MISSING_PATH' });
  }
  const resolved = path.resolve(trimmed);
  const parsed = path.parse(resolved);
  if (!resolved || resolved === parsed.root) {
    throw Object.assign(new Error('Please enter a specific Palworld save folder path.'), { code: 'MISSING_PATH' });
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw Object.assign(new Error(`Save directory not found: ${resolved}`), { code: 'FOLDER_NOT_FOUND' });
  }
  return resolved;
}

async function handleLoadFolder(req: express.Request, res: express.Response): Promise<void> {
  try {
    const rawDir = String(req.body?.folderPath ?? '');
    const platform: 'steam' | 'xbox' = req.body?.platform === 'xbox' ? 'xbox' : 'steam';
    const srcDir = validateSafeDirectory(rawDir);

    const levelSav = findFileCaseInsensitive(srcDir, 'level.sav');
    if (!levelSav) {
      res.status(404).json({
        ok: false,
        code: 'MISSING_LEVEL_SAV',
        error: `Level.sav not found inside ${srcDir}.`,
      });
      return;
    }

    const loadRoot = path.dirname(levelSav);
    let backupPath: string;
    try {
      backupPath = createDirectoryBackup(loadRoot, path.basename(loadRoot));
    } catch (err) {
      const e = err as NodeJS.ErrnoException;
      const locked = e.code === 'EACCES' || e.code === 'EPERM' || e.code === 'EBUSY';
      res.status(locked ? 423 : 500).json({
        ok: false,
        code: locked ? 'FILE_LOCKED' : 'BACKUP_FAILED',
        error: `Could not create backup before reading: ${e.message}`,
      });
      return;
    }

    const folderGps = findFileCaseInsensitive(srcDir, 'globalpalstorage.sav');
    const bridgeArgs = ['load', '--dir', loadRoot, '--platform', platform];
    if (folderGps) bridgeArgs.push('--gps', folderGps);
    const bridgeRes = await runBridge(bridgeArgs);
    if (!bridgeRes.ok || !bridgeRes.world) {
      const code = bridgeRes.code ?? 'PARSE_ERROR';
      res.status(statusForErrorCode(code)).json({
        ok: false,
        code,
        error: bridgeRes.error ?? 'Unable to parse save directory.',
        details: bridgeRes.details,
      });
      return;
    }

    const id = crypto.randomUUID();
    const world = bridgeRes.world as {
      globalStoragePath?: string | null;
      hasGlobalStorage?: boolean;
      hasDps?: boolean;
      dpsFiles?: string[];
    };
    sessions.set(id, {
      id,
      origin: 'folder',
      dirPath: loadRoot,
      outDirPath: loadRoot,
      backupPath,
      globalStoragePath: world.globalStoragePath ?? null,
      createdAt: Date.now(),
    });

    const diagnostics = bridgeRes.diagnostics ?? (world as { diagnostics?: unknown }).diagnostics;
    res.json({
      ok: true,
      sessionId: id,
      backupPath,
      hasDps: Boolean(world.hasDps),
      dpsFiles: Array.isArray(world.dpsFiles) ? world.dpsFiles : [],
      hasGlobalStorage: Boolean(world.hasGlobalStorage),
      diagnostics,
      world: { ...world, backupPath, ...(diagnostics ? { diagnostics } : {}) },
    });
  } catch (err) {
    const e = err as { code?: string; message?: string };
    const code = e.code ?? 'PARSE_ERROR';
    res.status(statusForErrorCode(code)).json({
      ok: false,
      code,
      error: e.message ?? 'Failed to open save folder.',
    });
  }
}

async function handleLoadUpload(req: express.Request, res: express.Response): Promise<void> {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (files.length === 0) {
    res.status(400).json({ ok: false, code: 'NO_FILES', error: 'No .sav or .zip file uploaded.' });
    return;
  }

  const sessionId = crypto.randomUUID();
  const sessionDir = path.join(TEMP_ROOT, sessionId, 'in');
  const outDir = path.join(TEMP_ROOT, sessionId, 'out');
  fs.mkdirSync(sessionDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });

  const rawRel = req.body?.relativePaths;
  const relList: string[] = Array.isArray(rawRel)
    ? rawRel.map(String)
    : typeof rawRel === 'string'
      ? [rawRel]
      : [];

  try {
    const platform: 'steam' | 'xbox' = req.body?.platform === 'xbox' ? 'xbox' : 'steam';

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const relName = (relList[i] && relList[i].trim()) ? relList[i] : file.originalname;
      const normRel = relName.replace(/\\/g, '/');
      if (isBackupPath(normRel)) {
        fs.rmSync(file.path, { force: true });
        continue;
      }

      const lower = file.originalname.toLowerCase();
      if (lower.endsWith('.zip')) {
        const zip = new AdmZip(file.path);
        for (const entry of zip.getEntries()) {
          if (entry.isDirectory || isBackupPath(entry.entryName)) continue;
          const entryDest = assertInsideDir(sessionDir, path.join(sessionDir, entry.entryName));
          fs.mkdirSync(path.dirname(entryDest), { recursive: true });
          fs.writeFileSync(entryDest, entry.getData());
        }
      } else {
        const parts = normRel.split('/').filter((p) => p && p !== '.');
        const safeBase = path.basename(parts[parts.length - 1] || file.originalname);
        const lowerParts = parts.map((p) => p.toLowerCase());
        const canonicalRoot = ROOT_SAV_NAMES.get(safeBase.toLowerCase());
        let target: string;
        if (canonicalRoot) {
          target = assertInsideDir(sessionDir, path.join(sessionDir, canonicalRoot));
        } else if (lowerParts.includes('players')) {
          const pIdx = lowerParts.indexOf('players');
          const subParts = parts.slice(pIdx);
          target = assertInsideDir(sessionDir, path.join(sessionDir, ...subParts));
        } else {
          target = assertInsideDir(sessionDir, path.join(sessionDir, 'Players', safeBase));
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(file.path, target);
      }
      fs.rmSync(file.path, { force: true });
    }

    const levelSavMatch = findFileCaseInsensitive(sessionDir, 'level.sav');
    if (!levelSavMatch) {
      const gpsMatch = findFileCaseInsensitive(sessionDir, 'globalpalstorage.sav');
      if (gpsMatch) {
        const backupPath = createDirectoryBackup(path.dirname(gpsMatch), 'gps');
        const bridgeRes = await runBridge(['load-gps', '--file', gpsMatch]);
        if (!bridgeRes.ok) {
          const code = bridgeRes.code ?? 'PARSE_ERROR';
          res.status(statusForErrorCode(code)).json({
            ok: false,
            code,
            error: (bridgeRes.error as string) ?? 'Could not parse GlobalPalStorage.sav.',
            details: bridgeRes.details,
          });
          return;
        }
        const gpsId = crypto.randomUUID();
        const gpsDir = path.join(TEMP_ROOT, '_gps');
        fs.mkdirSync(gpsDir, { recursive: true });
        const keptGpsPath = assertInsideDir(gpsDir, path.join(gpsDir, `${gpsId}.sav`));
        fs.copyFileSync(gpsMatch, keptGpsPath);
        gpsUploadPaths.set(gpsId, keptGpsPath);

        sessions.set(sessionId, {
          id: sessionId,
          origin: 'gps_upload',
          dirPath: path.dirname(gpsMatch),
          outDirPath: outDir,
          backupPath,
          globalStoragePath: keptGpsPath,
          createdAt: Date.now(),
        });

        const pals = Array.isArray(bridgeRes.pals) ? bridgeRes.pals : [];
        res.json({
          ok: true,
          sessionId,
          backupPath,
          hasDps: false,
          dpsFiles: [],
          hasGlobalStorage: true,
          diagnostics: bridgeRes.diagnostics,
          world: {
            ...buildStandaloneGpsWorld(keptGpsPath, gpsId, platform, pals, bridgeRes.diagnostics),
            backupPath,
          },
        });
        return;
      }

      res.status(404).json({
        ok: false,
        code: 'MISSING_LEVEL_SAV',
        error:
          'Level.sav was not found in your selection. Select your world save folder, Level.sav (with optional Players/*.sav / *_dps.sav files), or GlobalPalStorage.sav.',
      });
      return;
    }

    const loadRoot = path.dirname(levelSavMatch);
    normalizeRootSavCasing(loadRoot);
    const backupPath = createDirectoryBackup(loadRoot, 'upload');

    const nestedGps = findFileCaseInsensitive(sessionDir, 'globalpalstorage.sav');
    const uploadBridgeArgs = ['load', '--dir', loadRoot, '--platform', platform];
    if (nestedGps) uploadBridgeArgs.push('--gps', nestedGps);
    const bridgeRes = await runBridge(uploadBridgeArgs);
    if (!bridgeRes.ok || !bridgeRes.world) {
      const code = bridgeRes.code ?? 'PARSE_ERROR';
      res.status(statusForErrorCode(code)).json({
        ok: false,
        code,
        error:
          (bridgeRes.error as string) ??
          'Could not parse uploaded .sav file. Ensure Python + palworld-save-tools is installed on the host.',
        details: bridgeRes.details,
      });
      return;
    }

    const world = bridgeRes.world as {
      globalStoragePath?: string | null;
      hasGlobalStorage?: boolean;
      hasDps?: boolean;
      dpsFiles?: string[];
    };
    const gpsPath = fs.existsSync(path.join(loadRoot, 'GlobalPalStorage.sav'))
      ? path.join(loadRoot, 'GlobalPalStorage.sav')
      : world.globalStoragePath ?? null;

    sessions.set(sessionId, {
      id: sessionId,
      origin: 'upload',
      dirPath: loadRoot,
      outDirPath: outDir,
      backupPath,
      globalStoragePath: gpsPath,
      createdAt: Date.now(),
    });

    const diagnostics = bridgeRes.diagnostics ?? (world as { diagnostics?: unknown }).diagnostics;
    res.json({
      ok: true,
      sessionId,
      backupPath,
      hasDps: Boolean(world.hasDps),
      dpsFiles: Array.isArray(world.dpsFiles) ? world.dpsFiles : [],
      hasGlobalStorage: Boolean(world.hasGlobalStorage || gpsPath),
      diagnostics,
      world: { ...world, backupPath, ...(diagnostics ? { diagnostics } : {}) },
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      code: 'PARSE_ERROR',
      error: err instanceof Error ? err.message : 'Save upload processing failed.',
    });
  } finally {
    for (const file of files) {
      if (fs.existsSync(file.path)) {
        fs.rmSync(file.path, { force: true });
      }
    }
  }
}

async function handleSaveWrite(req: express.Request, res: express.Response): Promise<void> {
  const sessionId = String(req.body?.sessionId ?? '');
  const world = req.body?.world as { pals?: Array<{ container?: string }> } | undefined;
  const session = sessions.get(sessionId);
  if (!session || !world) {
    res.status(404).json({
      ok: false,
      code: 'SESSION_NOT_FOUND',
      error: 'Active .sav session not found. Reload your save first.',
    });
    return;
  }

  const payloadPath = path.join(TEMP_ROOT, `payload-${sessionId}.json`);
  const gpsPayloadPath = path.join(TEMP_ROOT, `gps-payload-${sessionId}.json`);
  try {
    let backupPath: string;
    try {
      backupPath = createDirectoryBackup(session.dirPath, 'pre-save');
    } catch (err) {
      const e = err as NodeJS.ErrnoException;
      const locked = e.code === 'EACCES' || e.code === 'EPERM' || e.code === 'EBUSY';
      res.status(locked ? 423 : 500).json({
        ok: false,
        code: locked ? 'FILE_LOCKED' : 'BACKUP_FAILED',
        error: `Cannot back up save file before writing: ${e.message}`,
      });
      return;
    }

    const modifiedFiles: string[] = [];

    if (session.origin === 'gps_upload') {
      const gpsSrc = session.globalStoragePath;
      if (!gpsSrc || !fs.existsSync(gpsSrc)) {
        res.status(404).json({ ok: false, code: 'MISSING_FILE', error: 'GlobalPalStorage.sav not present.' });
        return;
      }
      const globalPals = Array.isArray(world.pals) ? world.pals.filter((p) => p.container === 'global') : [];
      fs.writeFileSync(gpsPayloadPath, JSON.stringify({ pals: globalPals }), 'utf8');
      const dstGps = path.join(session.outDirPath, 'GlobalPalStorage.sav');
      const gpsRes = await runBridge(['save-gps', '--file', gpsSrc, '--out', dstGps, '--payload', gpsPayloadPath]);
      fs.rmSync(gpsPayloadPath, { force: true });
      if (!gpsRes.ok) {
        const code = gpsRes.code ?? 'SAVE_ERROR';
        res.status(statusForErrorCode(code)).json({ ok: false, code, error: gpsRes.error ?? 'GPS write failed.' });
        return;
      }
      modifiedFiles.push('GlobalPalStorage.sav');
      res.json({
        ok: true,
        mode: session.origin,
        backupPath,
        backups: [backupPath],
        modifiedFiles,
        downloadUrl: `/api/download/${session.id}`,
      });
      return;
    }

    fs.writeFileSync(payloadPath, JSON.stringify({ world }), 'utf8');

    const backups: string[] = [backupPath];
    if (session.origin === 'folder') {
      const levelBak = createBackup(path.join(session.dirPath, 'Level.sav'));
      if (levelBak) backups.push(levelBak);
      const playersDir = path.join(session.dirPath, 'Players');
      if (fs.existsSync(playersDir)) {
        for (const f of fs.readdirSync(playersDir)) {
          if (f.toLowerCase().endsWith('.sav')) {
            const pBak = createBackup(path.join(playersDir, f));
            if (pBak) backups.push(pBak);
          }
        }
      }
    }

    if (session.origin === 'upload') {
      for (const extraName of ['LevelMeta.sav', 'WorldOption.sav', 'GlobalPalStorage.sav', 'LocalData.sav']) {
        const srcExtra = path.join(session.dirPath, extraName);
        const dstExtra = path.join(session.outDirPath, extraName);
        if (fs.existsSync(srcExtra) && !fs.existsSync(dstExtra)) {
          fs.copyFileSync(srcExtra, dstExtra);
        }
      }
    }

    const bridgeRes = await runBridge([
      'save',
      '--dir',
      session.dirPath,
      '--out',
      session.outDirPath,
      '--payload',
      payloadPath,
    ]);
    fs.rmSync(payloadPath, { force: true });

    if (!bridgeRes.ok) {
      const code = bridgeRes.code ?? 'SAVE_ERROR';
      res.status(statusForErrorCode(code)).json({
        ok: false,
        code,
        error: bridgeRes.error ?? 'Save write failed.',
        details: bridgeRes.details,
      });
      return;
    }

    modifiedFiles.push('Level.sav');

    const gpsSrc = session.globalStoragePath;
    if (gpsSrc && fs.existsSync(gpsSrc)) {
      const globalPals = Array.isArray(world.pals) ? world.pals.filter((p) => p.container === 'global') : [];
      fs.writeFileSync(gpsPayloadPath, JSON.stringify({ pals: globalPals }), 'utf8');
      const dstGps = session.origin === 'upload'
        ? path.join(session.outDirPath, 'GlobalPalStorage.sav')
        : gpsSrc;
      const gpsRes = await runBridge(['save-gps', '--file', gpsSrc, '--out', dstGps, '--payload', gpsPayloadPath]);
      fs.rmSync(gpsPayloadPath, { force: true });
      if (!gpsRes.ok) {
        const code = gpsRes.code ?? 'SAVE_ERROR';
        res.status(statusForErrorCode(code)).json({
          ok: false,
          code,
          error: gpsRes.error ?? 'Failed writing GlobalPalStorage.sav.',
        });
        return;
      }
      modifiedFiles.push('GlobalPalStorage.sav');
    }

    const playersOutDir = path.join(session.outDirPath, 'Players');
    if (fs.existsSync(playersOutDir)) {
      for (const f of fs.readdirSync(playersOutDir).sort()) {
        if (f.toLowerCase().endsWith('.sav')) {
          modifiedFiles.push(`Players/${f}`);
        }
      }
    }

    res.json({
      ok: true,
      mode: session.origin,
      backupPath,
      backups,
      modifiedFiles,
      downloadUrl: session.origin === 'upload' ? `/api/download/${session.id}` : undefined,
    });
  } catch (err) {
    fs.rmSync(payloadPath, { force: true });
    fs.rmSync(gpsPayloadPath, { force: true });
    res.status(500).json({
      ok: false,
      code: 'SAVE_ERROR',
      error: err instanceof Error ? err.message : 'Failed writing .sav output.',
    });
  }
}



function collectExportFiles(session: SaveSession): Map<string, string> {
  const fileMap = new Map<string, string>();

  function scanDir(dir: string, prefix = ''): void {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      if (ent.isDirectory() && ent.name.toLowerCase() === 'players') {
        scanDir(full, 'Players');
      } else if (ent.isFile() && ent.name.toLowerCase().endsWith('.sav')) {
        fileMap.set(rel, full);
      }
    }
  }

  // 1. Scan original uploaded files as baseline
  scanDir(session.dirPath);
  // 2. Scan patched output directory to override modified files
  scanDir(session.outDirPath);

  // 3. Ensure GlobalPalStorage is included if tracked
  if (session.globalStoragePath && fs.existsSync(session.globalStoragePath) && !fileMap.has('GlobalPalStorage.sav')) {
    fileMap.set('GlobalPalStorage.sav', session.globalStoragePath);
  }

  return fileMap;
}

function buildSessionZipBuffer(session: SaveSession): { buffer: Buffer; files: Array<{ name: string; size: number }> } {
  const fileMap = collectExportFiles(session);
  if (fileMap.size === 0) {
    throw Object.assign(new Error('No save files found to export. Please load a valid save first.'), {
      code: 'NO_FILES_TO_EXPORT',
    });
  }

  const zip = new AdmZip();
  const fileList: Array<{ name: string; size: number }> = [];

  for (const [relPath, absPath] of fileMap.entries()) {
    if (!fs.existsSync(absPath)) continue;
    const stat = fs.statSync(absPath);
    if (stat.size === 0) continue;

    const parts = relPath.split('/').filter(Boolean);
    const fileName = parts.pop() || path.basename(absPath);
    const zipFolder = parts.join('/');

    zip.addLocalFile(absPath, zipFolder, fileName);
    fileList.push({ name: relPath, size: stat.size });
  }

  if (fileList.length === 0) {
    throw Object.assign(new Error('Export directory contains only empty files.'), {
      code: 'EMPTY_FILES',
    });
  }

  const buffer = zip.toBuffer();
  // Validate standard ZIP magic bytes PK\x03\x04
  if (buffer.length < 22 || buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
    throw Object.assign(new Error('ZIP generation resulted in an invalid archive structure.'), {
      code: 'ZIP_CORRUPT',
    });
  }

  return { buffer, files: fileList };
}

function handleDownload(req: express.Request, res: express.Response): void {
  const sessionId = String(req.params.sessionId || '');
  const session = sessions.get(sessionId);
  if (!session) {
    res.status(404).json({ ok: false, code: 'SESSION_NOT_FOUND', error: 'Save session not found or expired. Reload your save.' });
    return;
  }

  try {
    const { buffer, files } = buildSessionZipBuffer(session);
    console.log(
      `[ZIP Export] Session ${sessionId}: Built zip with ${files.length} file(s) (${buffer.length} bytes):`,
      files.map((f) => `${f.name} [${f.size}b]`).join(', '),
    );

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="palworld-edited-save.zip"');
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.send(buffer);
  } catch (err) {
    const e = err as { code?: string; message?: string };
    const code = e.code ?? 'ZIP_ERROR';
    res.status(code === 'NO_FILES_TO_EXPORT' ? 404 : 500).json({
      ok: false,
      code,
      error: e.message || 'Failed building export ZIP archive.',
    });
  }
}

function handleDownloadManifest(req: express.Request, res: express.Response): void {
  const sessionId = String(req.params.sessionId || '');
  const session = sessions.get(sessionId);
  if (!session) {
    res.status(404).json({ ok: false, code: 'SESSION_NOT_FOUND', error: 'Save session not found.' });
    return;
  }

  const fileMap = collectExportFiles(session);
  const outResolved = path.resolve(session.outDirPath);
  const files = Array.from(fileMap.entries()).map(([relPath, absPath]) => {
    const stat = fs.existsSync(absPath) ? fs.statSync(absPath) : null;
    const isOut = absPath.startsWith(outResolved);
    return {
      name: relPath,
      size: stat?.size ?? 0,
      source: isOut ? 'patched' : 'original',
      downloadUrl: `/api/download/${sessionId}/file/${encodeURIComponent(relPath)}`,
    };
  });

  const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
  res.json({ ok: true, sessionId, files, totalBytes });
}

function handleDownloadSingleFile(req: express.Request, res: express.Response): void {
  const sessionId = String(req.params.sessionId || '');
  const session = sessions.get(sessionId);
  if (!session) {
    res.status(404).json({ ok: false, code: 'SESSION_NOT_FOUND', error: 'Save session not found.' });
    return;
  }

  const targetFile = (req.params as Record<string, string>)[0] || req.params.fileName || '';
  const decoded = decodeURIComponent(targetFile).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!decoded || decoded.includes('..')) {
    res.status(400).json({ ok: false, code: 'INVALID_FILE', error: 'Invalid file requested.' });
    return;
  }

  const fileMap = collectExportFiles(session);
  let matchedAbsPath: string | undefined;
  let matchedRelName: string = decoded;

  for (const [rel, abs] of fileMap.entries()) {
    if (rel.toLowerCase() === decoded.toLowerCase() || path.basename(rel).toLowerCase() === decoded.toLowerCase()) {
      matchedAbsPath = abs;
      matchedRelName = path.basename(rel);
      break;
    }
  }

  if (!matchedAbsPath || !fs.existsSync(matchedAbsPath)) {
    res.status(404).json({ ok: false, code: 'FILE_NOT_FOUND', error: `File '${decoded}' not found in save session.` });
    return;
  }

  const stat = fs.statSync(matchedAbsPath);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${matchedRelName}"`);
  res.setHeader('Content-Length', String(stat.size));
  fs.createReadStream(matchedAbsPath).pipe(res);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  const healthHandler = async (_req: express.Request, res: express.Response) => {
    const result = await runBridge(['check']);
    res.json(result);
  };
  app.get('/api/health', healthHandler);
  app.get('/api/save/health', healthHandler);

  app.post('/api/load', upload.array('files', 256), async (req, res) => {
    if (req.is('application/json')) {
      await handleLoadFolder(req, res);
      return;
    }
    await handleLoadUpload(req, res);
  });
  app.post('/api/save/open-folder', handleLoadFolder);
  app.post('/api/save/upload', upload.array('files', 256), handleLoadUpload);

  app.post('/api/save', handleSaveWrite);
  app.post('/api/save/write', handleSaveWrite);

  app.get('/api/download/:sessionId', handleDownload);
  app.get('/api/save/download/:sessionId', handleDownload);
  app.get('/api/download/:sessionId/manifest', handleDownloadManifest);
  app.get('/api/save/download/:sessionId/manifest', handleDownloadManifest);
  app.get('/api/download/:sessionId/file/*', handleDownloadSingleFile);
  app.get('/api/save/download/:sessionId/file/*', handleDownloadSingleFile);

  app.post('/api/save/gps/import', upload.single('file'), async (req, res) => {
    const file = req.file;
    const rawPath = req.body?.filePath ? String(req.body.filePath) : null;

    try {
      let targetPath = '';
      if (file) {
        const lower = file.originalname.toLowerCase();
        if (lower.endsWith('.json')) {
          const text = fs.readFileSync(file.path, 'utf8');
          fs.rmSync(file.path, { force: true });
          const parsed = JSON.parse(text);
          const pals = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.pals)
              ? parsed.pals
              : Array.isArray(parsed?.world?.pals)
                ? parsed.world.pals.filter((p: { container?: string }) => p.container === 'global')
                : null;
          if (!pals) {
            res.status(400).json({ ok: false, error: 'JSON file does not contain Global Pal entries.' });
            return;
          }
          res.json({ ok: true, pals, source: file.originalname });
          return;
        }
        targetPath = file.path;
      } else if (rawPath) {
        const resolved = path.resolve(rawPath.trim());
        if (!fs.existsSync(resolved)) {
          res.status(400).json({ ok: false, error: `File not found: ${resolved}` });
          return;
        }
        if (resolved.toLowerCase().endsWith('.json')) {
          const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
          const pals = Array.isArray(parsed) ? parsed : parsed?.pals ?? [];
          res.json({ ok: true, pals, source: resolved });
          return;
        }
        targetPath = resolved;
      } else {
        res.status(400).json({ ok: false, error: 'Provide a GlobalPalStorage.sav or .json file.' });
        return;
      }

      const bridgeRes = await runBridge(['load-gps', '--file', targetPath]);
      if (!bridgeRes.ok) {
        if (file) fs.rmSync(file.path, { force: true });
        res.status(400).json({ ok: false, error: bridgeRes.error ?? 'Failed parsing GlobalPalStorage.sav' });
        return;
      }

      let keptGpsPath: string | null = null;
      if (file) {
        const gpsId = crypto.randomUUID();
        const gpsDir = path.join(TEMP_ROOT, '_gps');
        fs.mkdirSync(gpsDir, { recursive: true });
        keptGpsPath = assertInsideDir(gpsDir, path.join(gpsDir, `${gpsId}.sav`));
        fs.copyFileSync(targetPath, keptGpsPath);
        fs.rmSync(file.path, { force: true });
        gpsUploadPaths.set(gpsId, keptGpsPath);
        res.json({
          ok: true,
          pals: bridgeRes.pals ?? [],
          source: file.originalname,
          gpsSessionId: gpsId,
          diagnostics: bridgeRes.diagnostics,
        });
        return;
      }

      res.json({
        ok: true,
        pals: bridgeRes.pals ?? [],
        source: rawPath,
        diagnostics: bridgeRes.diagnostics,
      });
    } catch (err) {
      if (file) fs.rmSync(file.path, { force: true });
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed importing Global Pal Storage.',
      });
    }
  });

  app.post('/api/save/gps/export', async (req, res) => {
    const pals = Array.isArray(req.body?.pals) ? req.body.pals : [];
    const sessionId = req.body?.sessionId ? String(req.body.sessionId) : null;
    const gpsSessionId = req.body?.gpsSessionId ? String(req.body.gpsSessionId) : null;
    const targetPath = req.body?.targetPath ? String(req.body.targetPath) : null;
    const session = sessionId ? sessions.get(sessionId) : undefined;
    const uploadedGpsPath = gpsSessionId ? gpsUploadPaths.get(gpsSessionId) : undefined;
    const sourceGps = targetPath || uploadedGpsPath || session?.globalStoragePath;

    if (!sourceGps || !fs.existsSync(sourceGps)) {
      res.status(400).json({
        ok: false,
        error: 'No source GlobalPalStorage.sav linked; import a GlobalPalStorage.sav or use JSON export.',
      });
      return;
    }

    const payloadPath = path.join(TEMP_ROOT, `gps-${Date.now()}.json`);
    const outPath = path.join(TEMP_ROOT, `GlobalPalStorage-${Date.now()}.sav`);
    try {
      fs.writeFileSync(payloadPath, JSON.stringify({ pals }), 'utf8');
      const writeTarget = targetPath ? path.resolve(targetPath) : outPath;
      if (targetPath && fs.existsSync(writeTarget)) {
        createBackup(writeTarget);
      }

      const bridgeRes = await runBridge([
        'save-gps',
        '--file',
        sourceGps,
        '--out',
        writeTarget,
        '--payload',
        payloadPath,
      ]);
      fs.rmSync(payloadPath, { force: true });

      if (!bridgeRes.ok) {
        res.status(400).json({ ok: false, error: bridgeRes.error ?? 'Failed writing GlobalPalStorage.sav' });
        return;
      }

      if (targetPath) {
        res.json({ ok: true, writtenPath: writeTarget });
        return;
      }

      const bytes = fs.readFileSync(outPath);
      fs.rmSync(outPath, { force: true });
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', 'attachment; filename="GlobalPalStorage.sav"');
      res.send(bytes);
    } catch (err) {
      fs.rmSync(payloadPath, { force: true });
      fs.rmSync(outPath, { force: true });
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed exporting GlobalPalStorage.sav.',
      });
    }
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api/')) {
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(400).json({ ok: false, error: message });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PalStudio Save Editor server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
