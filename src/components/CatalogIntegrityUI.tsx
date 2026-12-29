import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSearch,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { SaveDiagnostics } from '../types/palstudio';
import type { AssetMatchStatus, MissingManifestReport } from '../utils/assetResolver';
import type { WorldDiffSummary } from '../utils/saveDiff';

export function AssetStatusBadge({ status, compact = false }: { status: AssetMatchStatus; compact?: boolean }) {
  if (status === 'verified') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded font-semibold uppercase tracking-wide border ${
          compact ? 'px-1 py-0.25 text-[8px]' : 'px-1.5 py-0.5 text-[9px]'
        } bg-emerald-500/12 border-emerald-500/35 text-emerald-400`}
        title="Image path verified against manifest SHA-256 on disk"
      >
        {!compact && <CheckCircle2 className="w-2.5 h-2.5" />}
        Verified
      </span>
    );
  }
  if (status === 'fallback') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded font-semibold uppercase tracking-wide border ${
          compact ? 'px-1 py-0.25 text-[8px]' : 'px-1.5 py-0.5 text-[9px]'
        } bg-amber-500/12 border-amber-500/35 text-amber-400`}
        title="Manifest entry exists; using dedicated category fallback icon"
      >
        Fallback
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded font-semibold uppercase tracking-wide border ${
        compact ? 'px-1 py-0.25 text-[8px]' : 'px-1.5 py-0.5 text-[9px]'
      } bg-red-500/12 border-red-500/40 text-red-400`}
      title="ID not found in versioned manifest — raw ID preserved untouched on save"
    >
      Missing
    </span>
  );
}

export function MissingManifestBanner({ report }: { report: MissingManifestReport }) {
  const [expanded, setExpanded] = useState(false);
  if (report.totalMissing === 0) return null;

  return (
    <div className="mx-3 mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate font-semibold">
            Missing Manifest IDs ({report.totalMissing}) — raw IDs are preserved untouched on save.
          </span>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-medium text-amber-200 shrink-0"
        >
          {expanded ? 'Hide' : 'Details'}
          {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>
      {expanded && (
        <div className="mt-2 pt-2 border-t border-amber-500/25 grid grid-cols-1 md:grid-cols-3 gap-2 font-mono text-[10px]">
          {report.pals.length > 0 && (
            <div>
              <div className="font-sans font-semibold text-amber-300 mb-1">Pals ({report.pals.length})</div>
              <div className="max-h-24 overflow-auto space-y-0.5 text-amber-100/90">
                {report.pals.map((id) => (
                  <div key={id}>{id}</div>
                ))}
              </div>
            </div>
          )}
          {report.npcs.length > 0 && (
            <div>
              <div className="font-sans font-semibold text-amber-300 mb-1">NPCs ({report.npcs.length})</div>
              <div className="max-h-24 overflow-auto space-y-0.5 text-amber-100/90">
                {report.npcs.map((id) => (
                  <div key={id}>{id}</div>
                ))}
              </div>
            </div>
          )}
          {report.items.length > 0 && (
            <div>
              <div className="font-sans font-semibold text-amber-300 mb-1">Items ({report.items.length})</div>
              <div className="max-h-24 overflow-auto space-y-0.5 text-amber-100/90">
                {report.items.map((id) => (
                  <div key={id}>{id}</div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function formatByteSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SaveDiagnosticsPanel({ diagnostics }: { diagnostics?: SaveDiagnostics }) {
  const hasErrors = Boolean(diagnostics?.files?.some((f) => f.status === 'error'));
  const hasWarnings = Boolean((diagnostics?.warnings?.length ?? 0) > 0 || (diagnostics?.counts?.rawFallbacks ?? 0) > 0);
  const [inspectorOpen, setInspectorOpen] = useState(hasErrors);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [showAllWarnings, setShowAllWarnings] = useState(false);

  if (!diagnostics) return null;

  const counts = diagnostics.counts;
  const errorFiles = diagnostics.files.filter((f) => f.status === 'error');

  return (
    <div className="mx-3 mt-2 space-y-2">
      {(hasErrors || hasWarnings) && !bannerDismissed && (
        <div
          role="status"
          className={`rounded-lg border px-3 py-2 text-xs ${
            hasErrors
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${hasErrors ? 'text-rose-400' : 'text-amber-400'}`}
              />
              <div className="min-w-0 space-y-1">
                <div className="font-semibold">
                  {hasErrors
                    ? `Partial Save Parse Error (${errorFiles.length} file${errorFiles.length === 1 ? '' : 's'} failed)`
                    : `Save Parser Notice (${diagnostics.warnings.length})`}
                </div>
                {errorFiles.map((ef) => (
                  <div key={ef.relativePath} className="font-mono text-[11px] break-all opacity-95">
                    {ef.relativePath}: {ef.error || 'Failed to decode GVAS structure'}
                  </div>
                ))}
                {(showAllWarnings ? diagnostics.warnings : diagnostics.warnings.slice(0, 3)).map((warn, i) => (
                  <div key={i} className="text-[11px] opacity-90">
                    {warn}
                  </div>
                ))}
                {diagnostics.warnings.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllWarnings((v) => !v)}
                    className="text-[10px] font-semibold underline opacity-90 hover:opacity-100"
                  >
                    {showAllWarnings
                      ? 'Show fewer warnings'
                      : `Show all ${diagnostics.warnings.length} warnings`}
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                className="rounded border border-current/25 px-2 py-0.5 text-[11px] font-medium hover:bg-white/10"
              >
                {inspectorOpen ? 'Hide Inspector' : 'Open Inspector'}
              </button>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                aria-label="Dismiss diagnostic notice"
                className="rounded p-0.5 opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white/80 dark:border-[#232938] dark:bg-[#11151e]/85">
        <button
          type="button"
          onClick={() => setInspectorOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[11px] text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              <FileSearch className="h-3.5 w-3.5 text-blue-500" />
              Save Diagnostics
            </span>
            <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
              {diagnostics.files.length} file{diagnostics.files.length === 1 ? '' : 's'}
              {' · '}
              {counts.playersFromSav + counts.playersFromLevel > 0
                ? `${Math.max(counts.playersFromSav, counts.playersFromLevel)} players`
                : '0 players'}
              {' · '}
              {counts.matchedInventoryContainers} inv containers
              {' · '}
              {counts.palboxPals} palbox / {counts.partyPals} party / {counts.basePals} base
              {counts.globalPals > 0 ? ` / ${counts.globalPals} global` : ''}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 shrink-0">
            {inspectorOpen ? 'Hide' : 'Inspect'}
            {inspectorOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </span>
        </button>

        {inspectorOpen && (
          <div className="border-t border-slate-200 px-3 py-3 space-y-3 text-xs dark:border-[#232938]">
            {/* Parsed counts summary */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Parsed Entity & Container Counts
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7 font-mono text-[11px] tabular-nums">
                {[
                  { label: 'Players (Sav/Lvl)', val: `${counts.playersFromSav} / ${counts.playersFromLevel}` },
                  { label: 'CharSaveParam', val: String(counts.characterSaveParameterMap) },
                  { label: 'ItemContainers', val: `${counts.nonEmptyItemContainers}/${counts.itemContainersTotal}` },
                  { label: 'Matched Inv', val: String(counts.matchedInventoryContainers) },
                  { label: 'Party / Palbox', val: `${counts.partyPals} / ${counts.palboxPals}` },
                  { label: 'Base / Dim / GPS', val: `${counts.basePals} / ${counts.dimensionPals} / ${counts.globalPals}` },
                  { label: 'Bases / Groups / Raw', val: `${counts.baseCamps} / ${counts.groups} / ${counts.rawFallbacks}` },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 dark:border-[#222838] dark:bg-[#151a25]"
                  >
                    <div className="font-sans text-[10px] text-slate-500 dark:text-slate-400">{m.label}</div>
                    <div className="font-semibold text-slate-900 dark:text-white">{m.val}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* File headers & compression table */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Uploaded / Opened Save Files
              </div>
              <div className="overflow-x-auto rounded border border-slate-200 dark:border-[#222838]">
                <table className="w-full text-left font-mono text-[11px] tabular-nums">
                  <thead className="bg-slate-100 text-[10px] font-sans uppercase text-slate-500 dark:bg-[#161b26] dark:text-slate-400">
                    <tr>
                      <th className="px-2.5 py-1.5">File</th>
                      <th className="px-2.5 py-1.5">File Size</th>
                      <th className="px-2.5 py-1.5">Header / Magic</th>
                      <th className="px-2.5 py-1.5">Compression</th>
                      <th className="px-2.5 py-1.5">Uncompressed</th>
                      <th className="px-2.5 py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#222838]">
                    {diagnostics.files.map((f) => (
                      <tr key={f.relativePath} className="bg-white/60 dark:bg-[#11151e]">
                        <td className="px-2.5 py-1.5 font-semibold text-slate-800 dark:text-slate-200">
                          {f.relativePath}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                          {formatByteSize(f.bytes)}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                          {f.magic} · {f.saveType}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                          {f.compression}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                          {formatByteSize(f.uncompressedBytes)}
                        </td>
                        <td className="px-2.5 py-1.5">
                          {f.status === 'error' ? (
                            <span className="text-rose-400 font-semibold">error: {f.error}</span>
                          ) : f.status === 'warning' ? (
                            <span className="text-amber-400 font-semibold">warning</span>
                          ) : (
                            <span className="text-emerald-500 font-semibold">ok</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Player container GUID bindings */}
            {diagnostics.containerBindings.length > 0 && (
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Player Container GUID Resolution
                </div>
                <div className="overflow-x-auto rounded border border-slate-200 dark:border-[#222838]">
                  <table className="w-full text-left font-mono text-[10px]">
                    <thead className="bg-slate-100 font-sans uppercase text-slate-500 dark:bg-[#161b26] dark:text-slate-400">
                      <tr>
                        <th className="px-2 py-1.5">Player</th>
                        <th className="px-2 py-1.5">Source</th>
                        <th className="px-2 py-1.5">Bag (Common)</th>
                        <th className="px-2 py-1.5">Key Items</th>
                        <th className="px-2 py-1.5">Weapon</th>
                        <th className="px-2 py-1.5">Armor</th>
                        <th className="px-2 py-1.5">Food</th>
                        <th className="px-2 py-1.5">Party</th>
                        <th className="px-2 py-1.5">Palbox</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#222838]">
                      {diagnostics.containerBindings.map((b) => {
                        const fmt = (guid: string, count?: number) => {
                          if (!guid) return '—';
                          return typeof count === 'number' ? `${guid.slice(0, 8)} (${count})` : guid.slice(0, 8);
                        };
                        return (
                          <tr key={b.playerUid} className="bg-white/60 dark:bg-[#11151e]">
                            <td className="px-2 py-1.5 font-sans font-semibold text-slate-800 dark:text-slate-200">
                              {b.playerName}
                            </td>
                            <td className="px-2 py-1.5 text-slate-500 dark:text-slate-400">{b.source}</td>
                            <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300" title={b.common}>
                              {fmt(b.common, b.slotCounts?.common)}
                            </td>
                            <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300" title={b.essential}>
                              {fmt(b.essential, b.slotCounts?.essential)}
                            </td>
                            <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300" title={b.weapon}>
                              {fmt(b.weapon, b.slotCounts?.weapon)}
                            </td>
                            <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300" title={b.armor}>
                              {fmt(b.armor, b.slotCounts?.armor)}
                            </td>
                            <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300" title={b.food}>
                              {fmt(b.food, b.slotCounts?.food)}
                            </td>
                            <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300" title={b.party}>
                              {fmt(b.party, b.slotCounts?.party)}
                            </td>
                            <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300" title={b.palbox}>
                              {fmt(b.palbox, b.slotCounts?.palbox)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Full warnings & raw fallback list */}
            {(diagnostics.warnings.length > 0 || diagnostics.rawFallbacks.length > 0) && (
              <div className="space-y-1 rounded border border-amber-500/30 bg-amber-500/5 px-2.5 py-2 font-mono text-[10px] text-amber-300">
                <div className="font-sans font-semibold text-amber-200">
                  Parser Warnings & Raw Fallback Properties
                </div>
                {diagnostics.warnings.map((w, idx) => (
                  <div key={`w-${idx}`}>{w}</div>
                ))}
                {diagnostics.rawFallbacks.map((rf, idx) => (
                  <div key={`rf-${idx}`}>rawFallback: {rf}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function DiffPreviewModal({
  open,
  diff,
  saving,
  saveLabel,
  sessionId,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  diff: WorldDiffSummary;
  saving: boolean;
  saveLabel: string;
  sessionId?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Review Changes Before Saving ({diff.count})
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)]"
            aria-label="Close diff preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3 max-h-80 overflow-auto space-y-1.5">
          <div className="text-[11px] text-[var(--text-muted)] mb-2">
            Target: <span className="font-mono text-[var(--text-secondary)]">{saveLabel}</span>. A timestamped backup is
            created automatically in <span className="font-mono">backend/backups/</span> before writing.
          </div>
          {sessionId && (
            <div className="flex items-center flex-wrap gap-2 mb-3 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)]">
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">Direct Fallback Downloads:</span>
              <a
                href={`/api/download/${sessionId}`}
                download="palworld-edited-save.zip"
                className="inline-flex items-center gap-1 rounded bg-blue-500/10 px-2 py-0.5 text-[11px] font-medium text-blue-400 border border-blue-500/30 hover:bg-blue-500/20"
                title="Download full zip archive"
              >
                <Download className="w-3 h-3" /> Full ZIP
              </a>
              <a
                href={`/api/download/${sessionId}/file/Level.sav`}
                download="Level.sav"
                className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20"
                title="Direct download of Level.sav"
              >
                <Download className="w-3 h-3" /> Level.sav
              </a>
            </div>
          )}
          {diff.entries.length === 0 ? (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-4 text-center text-xs text-[var(--text-muted)]">
              No changes detected against the loaded baseline.
            </div>
          ) : (
            diff.entries.map((entry) => (
              <div
                key={`${entry.section}:${entry.id}`}
                className="flex items-start justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)]">
                      {entry.section}
                    </span>
                    <span className="font-semibold text-[var(--text-primary)] truncate">{entry.label}</span>
                    <span className="text-[10px] font-mono text-[var(--text-muted)] truncate">{entry.id.slice(0, 8)}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] font-mono text-[var(--text-muted)] truncate">
                    {entry.fields.join(', ')}
                  </div>
                </div>
                <span
                  className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded shrink-0 ${
                    entry.kind === 'added'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : entry.kind === 'removed'
                        ? 'bg-red-500/15 text-red-400'
                        : 'bg-blue-500/15 text-blue-400'
                  }`}
                >
                  {entry.kind}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card)]">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="px-3 py-1.5 rounded-md border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={saving}
            className="px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold disabled:opacity-60"
          >
            {saving ? 'Backing up & Saving...' : diff.count > 0 ? `Confirm Save (${diff.count})` : 'Save Copy'}
          </button>
        </div>
      </div>
    </div>
  );
}
