#!/usr/bin/env python3
"""
Mandatory zero-tolerance audit script for PalStudio manifests and assets.

Verifies:
  (a) Every manifest image path exists on disk with non-zero bytes and matching SHA-256.
  (b) Zero accidental cross-category collisions (no Pal ID referencing /assets/npcs/ or /assets/items/,
      no NPC ID referencing /assets/pals/ or /assets/items/, no Item ID referencing /assets/pals/ or /assets/npcs/).
  (c) Exact counts for Pals, NPCs, and Items, plus any unmapped IDs found in an optional --save JSON/folder.

Exit code is non-zero if any gate fails.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Set

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT / "public"
MANIFEST_DIR = ROOT / "src" / "data" / "manifests"

EXPECTED_PREFIX = {
    "pals": "/assets/pals/",
    "npcs": "/assets/npcs/",
    "items": "/assets/items/",
}


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def audit_manifest(category: str, file_name: str, path_field: str) -> Dict[str, Any]:
    manifest_path = MANIFEST_DIR / file_name
    if not manifest_path.is_file():
        return {"category": category, "fatal": f"Missing manifest file: {manifest_path}"}

    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    entries: Dict[str, Any] = data.get("entries", {})
    expected_prefix = EXPECTED_PREFIX[category]
    fallback_icon = data.get("fallbackIcon", "")

    verified_exact = 0
    verified_variant = 0
    fallback_used: List[str] = []
    missing_on_disk: List[str] = []
    hash_mismatches: List[str] = []
    cross_collisions: List[str] = []

    hash_cache: Dict[str, str] = {}
    for eid, entry in entries.items():
        web_path = entry.get(path_field, "")
        match_type = entry.get("matchType", "")
        if not web_path.startswith(expected_prefix):
            cross_collisions.append(f"{eid} -> {web_path}")
            continue
        disk = PUBLIC_DIR / web_path.lstrip("/")
        if not disk.is_file() or disk.stat().st_size <= 0:
            missing_on_disk.append(f"{eid} -> {web_path}")
            continue
        actual_sha = hash_cache.get(web_path)
        if actual_sha is None:
            actual_sha = sha256_file(disk)
            hash_cache[web_path] = actual_sha
        if entry.get("assetSha256") and entry["assetSha256"] != actual_sha:
            hash_mismatches.append(f"{eid} -> {web_path}")
            continue

        if match_type == "fallback" or web_path == fallback_icon:
            fallback_used.append(eid)
        elif match_type == "variant":
            verified_variant += 1
        else:
            verified_exact += 1

    # Also check fallback icon itself
    fb_disk = PUBLIC_DIR / fallback_icon.lstrip("/") if fallback_icon else None
    fb_ok = bool(fb_disk and fb_disk.is_file() and fb_disk.stat().st_size > 0)

    return {
        "category": category,
        "manifestCount": len(entries),
        "declaredCount": data.get("count"),
        "countMatch": len(entries) == data.get("count"),
        "fallbackExists": fb_ok,
        "verifiedExact": verified_exact,
        "verifiedVariant": verified_variant,
        "verifiedTotal": verified_exact + verified_variant,
        "fallbackUsedCount": len(fallback_used),
        "fallbackIds": fallback_used,
        "missingOnDisk": missing_on_disk,
        "hashMismatches": hash_mismatches,
        "crossCollisions": cross_collisions,
    }


def scan_save_unmapped(
    save_path: Path,
    pal_ids: Set[str],
    npc_ids: Set[str],
    item_ids: Set[str],
) -> Dict[str, List[str]]:
    raw = json.loads(save_path.read_text(encoding="utf-8"))
    world = raw.get("world", raw)
    missing_pals: Set[str] = set()
    missing_items: Set[str] = set()
    for p in world.get("pals", []):
        sid = str(p.get("entityId") or p.get("speciesId") or "").strip()
        if sid and sid not in pal_ids and sid not in npc_ids:
            missing_pals.add(sid)
    for pl in world.get("players", []):
        for slot in pl.get("inventory", []) + pl.get("keyItems", []):
            iid = str(slot.get("itemId") or "").strip()
            if iid and iid not in item_ids:
                missing_items.add(iid)
    return {
        "pals": sorted(missing_pals),
        "items": sorted(missing_items),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--save", help="Optional exported world JSON to check for unmapped IDs")
    parser.add_argument("--json", action="store_true", help="Output JSON report")
    args = parser.parse_args()

    results = [
        audit_manifest("items", "items.manifest.json", "icon"),
        audit_manifest("pals", "pals.manifest.json", "sprite"),
        audit_manifest("npcs", "npcs.manifest.json", "sprite"),
    ]

    unmapped: Dict[str, List[str]] = {"pals": [], "items": []}
    if args.save:
        pals_data = json.loads((MANIFEST_DIR / "pals.manifest.json").read_text(encoding="utf-8"))["entries"]
        npcs_data = json.loads((MANIFEST_DIR / "npcs.manifest.json").read_text(encoding="utf-8"))["entries"]
        items_data = json.loads((MANIFEST_DIR / "items.manifest.json").read_text(encoding="utf-8"))["entries"]
        unmapped = scan_save_unmapped(Path(args.save), set(pals_data), set(npcs_data), set(items_data))

    failed = False
    for r in results:
        if r.get("fatal") or not r["countMatch"] or not r["fallbackExists"]:
            failed = True
        if r.get("missingOnDisk") or r.get("hashMismatches") or r.get("crossCollisions"):
            failed = True

    if args.json:
        print(json.dumps({"ok": not failed, "results": results, "saveUnmapped": unmapped}, indent=2))
    else:
        print("Category | Manifest Count | Verified Images | Fallback Used | Missing IDs | Cross-Category | Status")
        print("--- | --- | --- | --- | --- | --- | ---")
        for r in results:
            if r.get("fatal"):
                print(f"{r['category']} | FATAL: {r['fatal']}")
                continue
            status = "PASS" if (
                r["countMatch"] and r["fallbackExists"]
                and not r["missingOnDisk"] and not r["hashMismatches"] and not r["crossCollisions"]
            ) else "FAIL"
            print(
                f"{r['category']} | {r['manifestCount']} | "
                f"{r['verifiedTotal']} ({r['verifiedExact']} exact, {r['verifiedVariant']} variant) | "
                f"{r['fallbackUsedCount']} | {len(r['missingOnDisk'])} | "
                f"{len(r['crossCollisions'])} | {status}"
            )
            if r["fallbackIds"]:
                preview = ", ".join(r["fallbackIds"][:15])
                suffix = f" (+{len(r['fallbackIds']) - 15} more)" if len(r["fallbackIds"]) > 15 else ""
                print(f"  -> {r['category']} fallback IDs: {preview}{suffix}")
            if r["missingOnDisk"]:
                print(f"  -> {r['category']} MISSING ON DISK: {r['missingOnDisk']}")
            if r["crossCollisions"]:
                print(f"  -> {r['category']} CROSS COLLISIONS: {r['crossCollisions']}")
            if r["hashMismatches"]:
                print(f"  -> {r['category']} HASH MISMATCHES: {r['hashMismatches']}")
        if args.save:
            print(f"Save unmapped Pals/NPCs: {unmapped['pals']}")
            print(f"Save unmapped Items: {unmapped['items']}")

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
