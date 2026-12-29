import type {
  PalInstance,
  SaveDiagnosticDetails,
  SaveDiagnostics,
  SaveErrorCode,
  SaveHealthStatus,
  SavePlatform,
  WorldSaveState,
} from '../types/palstudio';

/**
 * Single API client module for PalStudio.
 *
 * - Set VITE_API_BASE_URL=http://localhost:8000/api when running the local FastAPI backend.
 * - Defaults to relative "/api" so the integrated preview server on port 3000 works out of the box.
 */
const RAW_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '/api';
export const API_BASE_URL = RAW_BASE.replace(/\/+$/, '');

export interface SaveApiError {
  ok: false;
  code: SaveErrorCode;
  error: string;
  details?: SaveDiagnosticDetails;
}

export interface LoadSaveResponse {
  ok: true;
  sessionId: string | null;
  backupPath?: string;
  hasDps?: boolean;
  dpsFiles?: string[];
  hasGlobalStorage?: boolean;
  diagnostics?: SaveDiagnostics;
  world: WorldSaveState;
}

export interface SaveChangesResponse {
  ok: true;
  mode: 'folder' | 'upload' | 'gps_upload';
  backupPath?: string;
  backups?: string[];
  modifiedFiles?: string[];
  downloadUrl?: string;
}

function extractApiError(payload: unknown, fallback: string): SaveApiError {
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const detail = obj.detail && typeof obj.detail === 'object' ? (obj.detail as Record<string, unknown>) : obj;
    return {
      ok: false,
      code: (typeof detail.code === 'string' ? detail.code : 'PARSE_ERROR') as SaveErrorCode,
      error:
        typeof detail.error === 'string'
          ? detail.error
          : typeof detail.detail === 'string'
            ? detail.detail
            : fallback,
      details: detail.details as SaveDiagnosticDetails | undefined,
    };
  }
  return { ok: false, code: 'PARSE_ERROR', error: fallback };
}

export function resolveDownloadUrl(downloadPath: string): string {
  if (/^https?:\/\//i.test(downloadPath)) return downloadPath;
  const origin = API_BASE_URL.replace(/\/api$/, '');
  return `${origin}${downloadPath.startsWith('/') ? '' : '/'}${downloadPath}`;
}

export async function getSaveHealth(): Promise<SaveHealthStatus> {
  try {
    const res = await fetch(`${API_BASE_URL}/health`);
    const data = (await res.json()) as SaveHealthStatus;
    return data;
  } catch {
    return {
      ok: false,
      saveToolsAvailable: false,
      oodleAvailable: false,
      supportedFormats: [],
      installHint: 'Start backend server (uvicorn main:app --reload or npm run dev)',
    };
  }
}

export async function loadSaveFolder(
  folderPath: string,
  platform: SavePlatform,
): Promise<LoadSaveResponse | SaveApiError> {
  const res = await fetch(`${API_BASE_URL}/load`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderPath, platform }),
  });
  const data = (await res.json()) as unknown;
  if (!res.ok || !(data as { ok?: boolean })?.ok || !(data as { world?: unknown })?.world) {
    return extractApiError(data, 'Failed to open save folder.');
  }
  return data as LoadSaveResponse;
}

export async function uploadSaveFiles(
  files: File[],
  platform: SavePlatform,
): Promise<LoadSaveResponse | SaveApiError> {
  const form = new FormData();
  form.append('platform', platform);
  for (const file of files) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    // Skip backup snapshots so folder selection stays fast
    if (`/${rel.replace(/\\/g, '/').toLowerCase()}/`.includes('/backup/')) {
      continue;
    }
    form.append('files', file);
    form.append('relativePaths', rel);
  }
  const res = await fetch(`${API_BASE_URL}/load`, {
    method: 'POST',
    body: form,
  });
  const data = (await res.json()) as unknown;
  if (!res.ok || !(data as { ok?: boolean })?.ok || !(data as { world?: unknown })?.world) {
    return extractApiError(data, 'Could not parse uploaded .sav file.');
  }
  return data as LoadSaveResponse;
}

export async function saveWorldChanges(
  sessionId: string,
  world: WorldSaveState,
): Promise<SaveChangesResponse | SaveApiError> {
  const res = await fetch(`${API_BASE_URL}/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, world }),
  });
  const data = (await res.json()) as unknown;
  if (!res.ok || !(data as { ok?: boolean })?.ok) {
    return extractApiError(data, 'Failed writing .sav changes.');
  }
  return data as SaveChangesResponse;
}

export async function importGlobalStorageSav(opts: {
  file?: File;
  filePath?: string;
}): Promise<{
  ok: true;
  pals: PalInstance[];
  source?: string;
  gpsSessionId?: string;
  diagnostics?: SaveDiagnostics;
} | SaveApiError> {
  const res = opts.file
    ? await (() => {
        const form = new FormData();
        form.append('file', opts.file);
        return fetch(`${API_BASE_URL}/save/gps/import`, { method: 'POST', body: form });
      })()
    : await fetch(`${API_BASE_URL}/save/gps/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: opts.filePath }),
      });
  const data = (await res.json()) as unknown;
  if (!res.ok || !(data as { ok?: boolean })?.ok) {
    return extractApiError(data, 'Failed importing GlobalPalStorage.sav.');
  }
  return data as {
    ok: true;
    pals: PalInstance[];
    source?: string;
    gpsSessionId?: string;
    diagnostics?: SaveDiagnostics;
  };
}

export async function exportGlobalStorageSav(body: {
  sessionId?: string | null;
  gpsSessionId?: string | null;
  targetPath?: string;
  pals: PalInstance[];
}): Promise<Response> {
  return fetch(`${API_BASE_URL}/save/gps/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
