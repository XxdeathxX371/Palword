#!/usr/bin/env python3
"""
Local FastAPI backend for PalStudio Save Editor.

Reuses the proven palworld-save-tools parser and compiled native Oodle library
(python/native/libpalooz.so) via python/palworld_bridge.py without implementing
a custom GVAS/PlZ/PlM parser.

Run locally:
    cd backend
    python -m venv .venv && source .venv/bin/activate   # Windows: .venv\\Scripts\\activate
    pip install -r requirements.txt
    uvicorn main:app --reload --port 8000
"""
from __future__ import annotations

import datetime as dt
import io
import json
import os
import shutil
import sys
import uuid
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent
PYTHON_DIR = PROJECT_ROOT / "python"
BACKUP_ROOT = BACKEND_DIR / "backups"
SESSION_ROOT = BACKEND_DIR / ".sessions"

BACKUP_ROOT.mkdir(parents=True, exist_ok=True)
SESSION_ROOT.mkdir(parents=True, exist_ok=True)

if str(PYTHON_DIR) not in sys.path:
    sys.path.insert(0, str(PYTHON_DIR))

import palworld_bridge as bridge  # noqa: E402

ROOT_SAV_MAP = {
    "level.sav": "Level.sav",
    "levelmeta.sav": "LevelMeta.sav",
    "worldoption.sav": "WorldOption.sav",
    "globalpalstorage.sav": "GlobalPalStorage.sav",
    "localdata.sav": "LocalData.sav",
}

DEFAULT_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
extra_origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]

app = FastAPI(title="PalStudio Save Editor API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(DEFAULT_ORIGINS + extra_origins)),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SESSIONS: Dict[str, Dict[str, Any]] = {}


def _safe_join(base: Path, rel: str) -> Path:
    base_resolved = base.resolve()
    cleaned = rel.replace("\\", "/").lstrip("/")
    target = (base_resolved / cleaned).resolve()
    if base_resolved not in target.parents and target != base_resolved:
        raise HTTPException(status_code=400, detail={"code": "UNSAFE_PATH", "error": "Unsafe file path rejected."})
    return target


def _timestamp() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d-%H%M%S-%f")[:-3]


def _backup_directory(src_dir: Path, label: str = "save") -> Path:
    """Create a timestamped backup copy in backend/backups/ BEFORE reading or modifying."""
    dest = BACKUP_ROOT / f"{_timestamp()}-{label}"
    dest.mkdir(parents=True, exist_ok=True)
    for item in src_dir.iterdir():
        if item.name.lower() == "backup":
            continue
        if item.is_file() and item.suffix.lower() == ".sav":
            shutil.copy2(item, dest / item.name)
        elif item.is_dir() and item.name.lower() == "players":
            players_dest = dest / "Players"
            players_dest.mkdir(exist_ok=True)
            for pf in item.iterdir():
                if pf.is_file() and pf.suffix.lower() == ".sav":
                    shutil.copy2(pf, players_dest / pf.name)
    return dest


def _find_file_ci(root: Path, filename_lower: str) -> Optional[Path]:
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d.lower() != "backup"]
        for fname in filenames:
            if fname.lower() == filename_lower:
                return Path(dirpath) / fname
    return None


def _normalize_root_casing(folder: Path) -> None:
    for item in folder.iterdir():
        if not item.is_file():
            continue
        canonical = ROOT_SAV_MAP.get(item.name.lower())
        if canonical and item.name != canonical:
            item.rename(folder / canonical)


def _save_format_http_error(exc: bridge.SaveFormatError) -> HTTPException:
    return HTTPException(
        status_code=422,
        detail={"ok": False, "code": exc.code, "error": str(exc), "details": exc.details},
    )


class SavePayloadModel(BaseModel):
    sessionId: Optional[str] = None
    world: Dict[str, Any] = Field(..., description="Updated WorldSaveState JSON covering all 5 editor views")


@app.get("/api/health")
@app.get("/api/save/health")
def health() -> Dict[str, Any]:
    return bridge.check_dependencies()


@app.post("/api/load")
async def load_save(
    request: Request,
    files: Optional[List[UploadFile]] = File(default=None),
    relativePaths: Optional[List[str]] = Form(default=None),
    platform: str = Form(default="steam"),
) -> JSONResponse:
    content_type = (request.headers.get("content-type") or "").lower()

    # Mode 1: JSON body with local save folderPath
    if "application/json" in content_type:
        body = await request.json()
        raw_dir = str(body.get("folderPath") or "").strip()
        plat = "xbox" if body.get("platform") == "xbox" else "steam"
        if not raw_dir:
            raise HTTPException(
                status_code=400,
                detail={"ok": False, "code": "MISSING_PATH", "error": "Provide a Palworld save folder path."},
            )
        src_dir = Path(raw_dir).expanduser().resolve()
        if not src_dir.exists() or not src_dir.is_dir():
            raise HTTPException(
                status_code=404,
                detail={"ok": False, "code": "FOLDER_NOT_FOUND", "error": f"Save folder not found: {src_dir}"},
            )
        level_sav = _find_file_ci(src_dir, "level.sav")
        if not level_sav:
            raise HTTPException(
                status_code=404,
                detail={
                    "ok": False,
                    "code": "MISSING_LEVEL_SAV",
                    "error": f"Level.sav not found inside {src_dir}.",
                },
            )
        load_root = level_sav.parent
        try:
            backup_dir = _backup_directory(load_root, load_root.name[:24] or "folder")
        except PermissionError as exc:
            raise HTTPException(
                status_code=423,
                detail={"ok": False, "code": "FILE_LOCKED", "error": f"Save file is locked or unreadable: {exc}"},
            )
        except OSError as exc:
            raise HTTPException(
                status_code=500,
                detail={"ok": False, "code": "BACKUP_FAILED", "error": f"Could not create backup before reading: {exc}"},
            )

        try:
            gps_found = _find_file_ci(src_dir, "globalpalstorage.sav")
            world = bridge._parse_world_folder(str(load_root), plat, str(gps_found) if gps_found else None)
        except bridge.SaveFormatError as exc:
            raise _save_format_http_error(exc)
        except PermissionError as exc:
            raise HTTPException(
                status_code=423,
                detail={"ok": False, "code": "FILE_LOCKED", "error": f"Save file is locked: {exc}"},
            )
        except FileNotFoundError as exc:
            raise HTTPException(
                status_code=404,
                detail={"ok": False, "code": "MISSING_FILE", "error": str(exc)},
            )
        except Exception as exc:
            raise HTTPException(
                status_code=422,
                detail={"ok": False, "code": "PARSE_ERROR", "error": str(exc)},
            )

        session_id = str(uuid.uuid4())
        SESSIONS[session_id] = {
            "id": session_id,
            "origin": "folder",
            "dirPath": str(load_root),
            "outDirPath": str(load_root),
            "backupPath": str(backup_dir),
            "globalStoragePath": world.get("globalStoragePath"),
        }
        return JSONResponse(
            {
                "ok": True,
                "sessionId": session_id,
                "backupPath": str(backup_dir),
                "hasDps": bool(world.get("hasDps")),
                "dpsFiles": world.get("dpsFiles", []),
                "hasGlobalStorage": bool(world.get("hasGlobalStorage")),
                "diagnostics": world.get("diagnostics"),
                "world": world,
            }
        )

    # Mode 2: Multipart upload of .sav files, folder selection (webkitdirectory), or .zip archive
    if not files:
        raise HTTPException(
            status_code=400,
            detail={"ok": False, "code": "NO_FILES", "error": "No .sav or .zip file provided."},
        )

    plat = "xbox" if platform == "xbox" else "steam"
    session_id = str(uuid.uuid4())
    session_dir = SESSION_ROOT / session_id / "in"
    out_dir = SESSION_ROOT / session_id / "out"
    session_dir.mkdir(parents=True, exist_ok=True)
    out_dir.mkdir(parents=True, exist_ok=True)

    rel_list = relativePaths or []
    for idx, upload in enumerate(files):
        orig_name = upload.filename or f"upload-{idx}.sav"
        rel_name = rel_list[idx] if idx < len(rel_list) and rel_list[idx] else orig_name
        norm_rel = rel_name.replace("\\", "/")
        if "/backup/" in f"/{norm_rel.lower()}/":
            continue
        raw = await upload.read()
        if orig_name.lower().endswith(".zip"):
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                for member in zf.infolist():
                    if member.is_dir():
                        continue
                    if "/backup/" in f"/{member.filename.lower()}/":
                        continue
                    dest = _safe_join(session_dir, member.filename)
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(zf.read(member.filename))
        else:
            parts = [p for p in norm_rel.split("/") if p]
            base = parts[-1]
            lower_parts = [p.lower() for p in parts]
            if base.lower() in ROOT_SAV_MAP:
                dest = _safe_join(session_dir, ROOT_SAV_MAP[base.lower()])
            elif "players" in lower_parts:
                p_idx = lower_parts.index("players")
                sub_rel = "/".join(parts[p_idx:])
                dest = _safe_join(session_dir, sub_rel)
            else:
                dest = _safe_join(session_dir, f"Players/{base}")
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(raw)

    level_sav = _find_file_ci(session_dir, "level.sav")
    if not level_sav:
        gps_match = _find_file_ci(session_dir, "globalpalstorage.sav")
        if gps_match:
            backup_dir = _backup_directory(gps_match.parent, "gps")
            try:
                pals, gps_meta, gps_warnings = bridge._load_gps_file_with_meta(str(gps_match))
            except bridge.SaveFormatError as exc:
                raise _save_format_http_error(exc)
            gps_meta["relativePath"] = gps_match.name
            gps_diag = {
                "files": [gps_meta],
                "counts": {
                    "playersFromSav": 0,
                    "playersFromLevel": 0,
                    "itemContainersTotal": 0,
                    "nonEmptyItemContainers": 0,
                    "matchedInventoryContainers": 0,
                    "characterSaveParameterMap": 0,
                    "palboxPals": 0,
                    "partyPals": 0,
                    "basePals": 0,
                    "dimensionPals": 0,
                    "globalPals": len(pals),
                    "baseCamps": 0,
                    "groups": 0,
                    "rawFallbacks": 0,
                },
                "containerBindings": [],
                "warnings": gps_warnings,
                "rawFallbacks": [],
            }
            SESSIONS[session_id] = {
                "id": session_id,
                "origin": "gps_upload",
                "dirPath": str(gps_match.parent),
                "outDirPath": str(out_dir),
                "backupPath": str(backup_dir),
                "globalStoragePath": str(gps_match),
            }
            return JSONResponse(
                {
                    "ok": True,
                    "sessionId": session_id,
                    "backupPath": str(backup_dir),
                    "hasDps": False,
                    "dpsFiles": [],
                    "hasGlobalStorage": True,
                    "diagnostics": gps_diag,
                    "world": {
                        "worldName": "GlobalPalStorage.sav",
                        "worldDay": 1,
                        "savePath": "GlobalPalStorage.sav",
                        "predatesEffigyTypes": False,
                        "platform": plat,
                        "saveOrigin": "upload",
                        "globalStoragePath": str(gps_match),
                        "hasGlobalStorage": True,
                        "hasDps": False,
                        "dpsFiles": [],
                        "players": [],
                        "pals": pals,
                        "guilds": [],
                        "upsCollections": [],
                        "palboxCapacity": max(960, len(pals) + 60),
                        "diagnostics": gps_diag,
                    },
                }
            )
        raise HTTPException(
            status_code=404,
            detail={
                "ok": False,
                "code": "MISSING_LEVEL_SAV",
                "error": "Level.sav was not found in your selection. Select your world save folder, Level.sav (+ optional Players/*.sav / *_dps.sav), or GlobalPalStorage.sav.",
            },
        )

    load_root = level_sav.parent
    _normalize_root_casing(load_root)
    backup_dir = _backup_directory(load_root, "upload")

    try:
        gps_found = _find_file_ci(session_dir, "globalpalstorage.sav")
        world = bridge._parse_world_folder(str(load_root), plat, str(gps_found) if gps_found else None)
    except bridge.SaveFormatError as exc:
        raise _save_format_http_error(exc)
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail={"ok": False, "code": "PARSE_ERROR", "error": str(exc)},
        )

    SESSIONS[session_id] = {
        "id": session_id,
        "origin": "upload",
        "dirPath": str(load_root),
        "outDirPath": str(out_dir),
        "backupPath": str(backup_dir),
        "globalStoragePath": world.get("globalStoragePath"),
    }
    return JSONResponse(
        {
            "ok": True,
            "sessionId": session_id,
            "backupPath": str(backup_dir),
            "hasDps": bool(world.get("hasDps")),
            "dpsFiles": world.get("dpsFiles", []),
            "hasGlobalStorage": bool(world.get("hasGlobalStorage")),
            "diagnostics": world.get("diagnostics"),
            "world": world,
        }
    )


@app.post("/api/save")
def save_changes(payload: SavePayloadModel) -> JSONResponse:
    if not payload.sessionId or payload.sessionId not in SESSIONS:
        raise HTTPException(
            status_code=404,
            detail={"ok": False, "code": "SESSION_NOT_FOUND", "error": "Active save session not found. Reload your save first."},
        )

    session = SESSIONS[payload.sessionId]
    src_dir = Path(session["dirPath"])
    out_dir = Path(session["outDirPath"])
    modified_files: List[str] = []

    try:
        # Always take a fresh timestamped backup before writing
        backup_dir = _backup_directory(src_dir, "pre-save")
    except PermissionError as exc:
        raise HTTPException(
            status_code=423,
            detail={"ok": False, "code": "FILE_LOCKED", "error": f"Cannot back up locked save file: {exc}"},
        )

    if session["origin"] == "upload":
        for extra_name in ("LevelMeta.sav", "WorldOption.sav", "GlobalPalStorage.sav", "LocalData.sav"):
            src_extra = src_dir / extra_name
            dst_extra = out_dir / extra_name
            if src_extra.is_file() and not dst_extra.exists():
                shutil.copy2(src_extra, dst_extra)

    try:
        if session["origin"] == "gps_upload":
            gps_src = session.get("globalStoragePath")
            if not gps_src or not Path(gps_src).is_file():
                raise HTTPException(
                    status_code=404,
                    detail={"ok": False, "code": "MISSING_GPS", "error": "GlobalPalStorage.sav not present."},
                )
            global_pals = [p for p in payload.world.get("pals", []) if p.get("container") == "global"]
            dst_gps = out_dir / "GlobalPalStorage.sav"
            bridge._save_gps_file(gps_src, str(dst_gps), global_pals)
            modified_files.append("GlobalPalStorage.sav")
        else:
            bridge._save_world_folder(str(src_dir), str(out_dir), {"world": payload.world})
            modified_files.append("Level.sav")
            gps_src = session.get("globalStoragePath")
            if gps_src and Path(gps_src).is_file():
                global_pals = [p for p in payload.world.get("pals", []) if p.get("container") == "global"]
                dst_gps = (out_dir / "GlobalPalStorage.sav") if session["origin"] == "upload" else Path(gps_src)
                bridge._save_gps_file(gps_src, str(dst_gps), global_pals)
                modified_files.append("GlobalPalStorage.sav")
            players_in = out_dir / "Players"
            if players_in.is_dir():
                for pf in sorted(players_in.iterdir()):
                    if pf.suffix.lower() == ".sav":
                        modified_files.append(f"Players/{pf.name}")
    except bridge.SaveFormatError as exc:
        raise _save_format_http_error(exc)
    except PermissionError as exc:
        raise HTTPException(
            status_code=423,
            detail={"ok": False, "code": "FILE_LOCKED", "error": f"Save file is locked: {exc}"},
        )
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail={"ok": False, "code": "SAVE_ERROR", "error": str(exc)},
        )

    resp: Dict[str, Any] = {
        "ok": True,
        "mode": session["origin"],
        "backupPath": str(backup_dir),
        "modifiedFiles": modified_files,
    }
    if session["origin"] in ("upload", "gps_upload"):
        resp["downloadUrl"] = f"/api/download/{session['id']}"
    return JSONResponse(resp)


@app.get("/api/download/{session_id}")
def download_patched(session_id: str) -> StreamingResponse:
    session = SESSIONS.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail={"ok": False, "code": "SESSION_NOT_FOUND", "error": "Session not found."})
    out_dir = Path(session["outDirPath"])
    if not out_dir.is_dir():
        raise HTTPException(status_code=404, detail={"ok": False, "code": "OUTPUT_MISSING", "error": "Patched save output missing."})

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in out_dir.rglob("*"):
            if file_path.is_file():
                zf.write(file_path, arcname=str(file_path.relative_to(out_dir)))
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="palworld-edited-save.zip"'},
    )
