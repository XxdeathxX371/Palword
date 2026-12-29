#!/usr/bin/env python3
"""
Generate complete, versioned, zero-truncation JSON manifests for PalStudio:
  - src/data/manifests/pals.manifest.json
  - src/data/manifests/npcs.manifest.json
  - src/data/manifests/items.manifest.json

Every image binding is strictly verified on disk (exists + non-zero bytes + SHA-256)
with zero accidental cross-category collisions:
  - Pals  -> /assets/pals/*  (fallback: /assets/pals/unknown.webp)
  - NPCs  -> /assets/npcs/*  (fallback: /assets/npcs/t_commonhuman_icon_normal.webp)
  - Items -> /assets/items/* (fallback: /assets/items/t_unknown_icon_normal.webp)
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT / "public"
CATALOG_PATH = ROOT / "src" / "data" / "generatedCatalog.json"
MANIFEST_DIR = ROOT / "src" / "data" / "manifests"

PAL_FALLBACK = "/assets/pals/unknown.webp"
NPC_FALLBACK = "/assets/npcs/t_commonhuman_icon_normal.webp"
ITEM_FALLBACK = "/assets/items/t_unknown_icon_normal.webp"

PALWORLD_DB_ORIGIN = "https://www.palworld-db.com"

_PREFIX_RE = re.compile(
    r"^(?:boss_|predator_|gym_|arena_|raid_|oilrig_|summon_|quest_[a-z0-9]+_)",
    re.I,
)
_SUFFIX_RE = re.compile(
    r"_(?:oilrig|quest_[a-z0-9_]+|boss|predator|arena|raid|invader|wild|npc|gym|summon|tower|alpha|variant|normal|hard|ex|max|avatar|servant|otomo|capture[0-9]*|0[0-9]|1[0-9]|2)$",
    re.I,
)

# Explicit verified overrides for known Pal IDs whose filenames differ in public/assets/pals/
EXPLICIT_PAL_VARIANT_MAP: Dict[str, Tuple[str, str]] = {
    "GYM_WorldTreeDragon": ("WorldTreeDragon", "/assets/pals/t_worldtreedragon_icon_normal.webp"),
    "GYM_BlackGriffon_2_Avatar": ("BlackGriffon", "/assets/pals/t_human_gym_blackgriffon_otomo_icon_normal.webp"),
    "GYM_ElecPanda_2": ("ElecPanda", "/assets/pals/elecpanda.webp"),
    "GYM_ElecPanda_Otomo": ("ElecPanda", "/assets/pals/elecpanda.webp"),
    "GYM_LilyQueen_2": ("LilyQueen", "/assets/pals/lilyqueen.webp"),
    "GYM_LilyQueen_otomo": ("LilyQueen", "/assets/pals/lilyqueen.webp"),
    "GYM_MoonQueen_2": ("MoonQueen", "/assets/pals/moonqueen.webp"),
    "GYM_MoonQueen_2_Servant": ("MoonQueen", "/assets/pals/moonqueen.webp"),
    "GYM_MoonQueen_otomo": ("MoonQueen", "/assets/pals/moonqueen.webp"),
    "GYM_SnowTigerBeastman_otomo": ("SnowTigerBeastman", "/assets/pals/snowtigerbeastman.webp"),
    "GYM_ThunderDragonMan_2": ("ThunderDragonMan", "/assets/pals/thunderdragonman.webp"),
    "GYM_ThunderDragonMan_otomo": ("ThunderDragonMan", "/assets/pals/thunderdragonman.webp"),
    "BOSS_KingWhale_Otomo": ("KingWhale", "/assets/pals/kingwhale.webp"),
    "KingWhale": ("KingWhale", "/assets/pals/kingwhale.webp"),
    "PREDATOR_WhiteShieldDragon_Quest": ("WhiteShieldDragon", "/assets/pals/whiteshielddragon.webp"),
    "Quest_Farmer03_PinkCat": ("PinkCat", "/assets/pals/pinkcat.webp"),
    "Quest_Farmer03_SheepBall": ("Sheepball", "/assets/pals/sheepball.webp"),
    "SUMMON_DarkAlien_MAX": ("DarkAlien", "/assets/pals/darkalien.webp"),
    "ThunderDragonMan_Quest_ElectricBoss": ("ThunderDragonMan", "/assets/pals/thunderdragonman.webp"),
}

# Explicit NPC/Human IDs incorrectly typed as kind='pal' in upstream generatedCatalog.json
RECLASSIFY_AS_NPC: Dict[str, str] = {
    "POLICE_HawkBird": "/assets/npcs/police_hawkbird.webp",
    "POLICE_ThunderDog": "/assets/npcs/police_thunderdog.webp",
}

# Canonical palworld-db.com NPC portrait mapping (local bundled PNG -> remote URL)
NPC_PORTRAIT_RULES: list[Tuple[re.Pattern[str], str, str]] = [
    (re.compile(r"believer.*fat|fat.*believer", re.I), "/assets/npcs/boss_npc_believer_fat.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Believer_Fat.png"),
    (re.compile(r"believer", re.I), "/assets/npcs/boss_npc_believer.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Believer.png"),
    (re.compile(r"firecult", re.I), "/assets/npcs/boss_npc_firecult.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_FireCult.png"),
    (re.compile(r"vikingelite", re.I), "/assets/npcs/boss_npc_vikingelite.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_VikingElite.png"),
    (re.compile(r"viking", re.I), "/assets/npcs/boss_npc_viking.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Viking.png"),
    (re.compile(r"ninjaelite", re.I), "/assets/npcs/boss_npc_male_ninjaelite.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Male_NinjaElite.png"),
    (re.compile(r"ninja", re.I), "/assets/npcs/boss_npc_male_ninja.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Male_Ninja.png"),
    (re.compile(r"scientist", re.I), "/assets/npcs/boss_npc_male_scientist.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Male_Scientist.png"),
    (re.compile(r"female.*desertpeople|desertpeople.*female", re.I), "/assets/npcs/boss_npc_female_desertpeople.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Female_DesertPeople.png"),
    (re.compile(r"desertpeople", re.I), "/assets/npcs/boss_npc_male_desertpeople.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Male_DesertPeople.png"),
    (re.compile(r"police.*old|old.*police", re.I), "/assets/npcs/boss_npc_police_old.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Police_Old.png"),
    (re.compile(r"police", re.I), "/assets/npcs/boss_npc_police.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Police.png"),
    (re.compile(r"darktrader", re.I), "/assets/npcs/boss_npc_darktrader.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_DarkTrader.png"),
    (re.compile(r"hunter.*fat|fat.*hunter|gatling", re.I), "/assets/npcs/boss_npc_hunter_fat.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Hunter_Fat.png"),
    (re.compile(r"hunter|poacher|robbery", re.I), "/assets/npcs/boss_npc_hunter.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Hunter.png"),
    (re.compile(r"female.*soldier|soldier.*female|ranger", re.I), "/assets/npcs/boss_npc_female_soldier.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Female_Soldier.png"),
    (re.compile(r"soldier|guard|invader|security|oilrig|guerrilla|bossdefeat", re.I), "/assets/npcs/boss_npc_male_soldier.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Male_Soldier.png"),
    (re.compile(r"female|presenter|maid|bride|witch|girl|lady", re.I), "/assets/npcs/boss_npc_female.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Female.png"),
    (re.compile(r".+", re.I), "/assets/npcs/boss_npc_male.png", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Male.png"),
]

_HASH_CACHE: Dict[str, Tuple[int, str]] = {}


def asset_meta(web_path: str) -> Optional[Tuple[int, str]]:
    if not web_path.startswith("/"):
        return None
    if web_path in _HASH_CACHE:
        return _HASH_CACHE[web_path]
    disk = PUBLIC_DIR / web_path.lstrip("/")
    if not disk.is_file():
        return None
    size = disk.stat().st_size
    if size <= 0:
        return None
    sha = hashlib.sha256(disk.read_bytes()).hexdigest()
    _HASH_CACHE[web_path] = (size, sha)
    return (size, sha)


def index_dir(rel_dir: str) -> Dict[str, str]:
    d = PUBLIC_DIR / "assets" / rel_dir
    out: Dict[str, str] = {}
    if not d.is_dir():
        return out
    for f in sorted(os.listdir(d)):
        full = d / f
        if full.is_file() and full.stat().st_size > 0:
            out[f.lower()] = f"/assets/{rel_dir}/{f}"
    return out


def _pal_remote_url(pal_id: str, base_id: Optional[str]) -> str:
    clean = (base_id or pal_id).strip()
    return f"{PALWORLD_DB_ORIGIN}/pals/{clean}.png"


def resolve_pal_asset(
    eid: str,
    raw_sprite: str,
    pal_index: Dict[str, str],
) -> Tuple[str, str, Optional[str], str]:
    """Return (web_path, match_type, base_id, remote_url)."""
    # 1. Explicit verified override map
    if eid in EXPLICIT_PAL_VARIANT_MAP:
        base_id, candidate = EXPLICIT_PAL_VARIANT_MAP[eid]
        if asset_meta(candidate):
            return candidate, "variant", base_id, _pal_remote_url(eid, base_id)

    # 2. Exact filename match in /assets/pals/
    low = eid.lower()
    for candidate_key in (f"{low}.webp", f"{low}.png", f"t_{low}_icon_normal.webp"):
        if candidate_key in pal_index:
            return pal_index[candidate_key], "verified", None, _pal_remote_url(eid, eid)

    # 3. Existing catalog sprite ONLY if it is strictly inside /assets/pals/ and not the fallback
    if raw_sprite.startswith("/assets/pals/") and raw_sprite != PAL_FALLBACK and asset_meta(raw_sprite):
        return raw_sprite, "verified", None, _pal_remote_url(eid, eid)

    # 4. Controlled variant -> base stripping strictly inside /assets/pals/
    cur = low
    for _ in range(4):
        nxt = _PREFIX_RE.sub("", cur)
        nxt = _SUFFIX_RE.sub("", nxt)
        if nxt == cur or not nxt:
            break
        cur = nxt
        for candidate_key in (f"{cur}.webp", f"{cur}.png", f"t_{cur}_icon_normal.webp"):
            if candidate_key in pal_index:
                return pal_index[candidate_key], "variant", cur, _pal_remote_url(eid, cur)

    # 5. Dedicated Pal fallback (NEVER an NPC or Item asset)
    return PAL_FALLBACK, "fallback", None, _pal_remote_url(eid, eid)


def resolve_npc_asset(
    eid: str,
    raw_sprite: str,
    npc_index: Dict[str, str],
) -> Tuple[str, str, str]:
    if eid in RECLASSIFY_AS_NPC and asset_meta(RECLASSIFY_AS_NPC[eid]):
        return RECLASSIFY_AS_NPC[eid], "verified", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Police.png"

    low = eid.lower()
    for candidate_key in (f"{low}.webp", f"{low}.png"):
        if candidate_key in npc_index and npc_index[candidate_key] != NPC_FALLBACK:
            remote_fallback = f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Male.png"
            for pat, _, rurl in NPC_PORTRAIT_RULES:
                if pat.search(eid):
                    remote_fallback = rurl
                    break
            return npc_index[candidate_key], "verified", remote_fallback

    if raw_sprite.startswith("/assets/npcs/") and raw_sprite != NPC_FALLBACK and asset_meta(raw_sprite):
        return raw_sprite, "verified", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Male.png"

    for pat, local_path, remote_url in NPC_PORTRAIT_RULES:
        if pat.search(eid) and asset_meta(local_path):
            return local_path, "verified", remote_url

    return NPC_FALLBACK, "fallback", f"{PALWORLD_DB_ORIGIN}/icons/npc/BOSS_NPC_Male.png"


def resolve_item_asset(
    item_id: str,
    raw_icon: str,
    item_index: Dict[str, str],
) -> Tuple[str, str, str]:
    if raw_icon.startswith("/assets/items/") and raw_icon != ITEM_FALLBACK and asset_meta(raw_icon):
        stem = Path(raw_icon).stem
        remote_url = f"{PALWORLD_DB_ORIGIN}/items/{stem}.png"
        return raw_icon, "verified", remote_url

    low = item_id.lower()
    for candidate_key in (
        f"t_icon_item_{low}.png",
        f"t_icon_item_{low}.webp",
        f"t_itemicon_{low}.png",
        f"t_itemicon_{low}.webp",
        f"t_{low}_icon_normal.webp",
        f"t_{low}_icon_normal.png",
        f"{low}.webp",
        f"{low}.png",
    ):
        if candidate_key in item_index and item_index[candidate_key] != ITEM_FALLBACK:
            resolved_path = item_index[candidate_key]
            remote_url = f"{PALWORLD_DB_ORIGIN}/items/T_icon_item_{item_id}.png" if "t_icon_item_" in candidate_key else f"{PALWORLD_DB_ORIGIN}/items/T_itemicon_{item_id}.png"
            return resolved_path, "verified", remote_url

    return ITEM_FALLBACK, "fallback", f"{PALWORLD_DB_ORIGIN}/items/T_itemicon_{item_id}.png"


EXTRA_REAL_ITEMS: list[Dict[str, str]] = [
    {
        "id": "Blueprint_Salvage_FishingBait_1_A",
        "name": "Fishing Bait (Simple) Schematic A",
        "typeA": "Material",
        "typeB": "Blueprint",
        "icon": "/assets/items/t_itemicon_material_blueprint.webp",
    },
    {
        "id": "Blueprint_Salvage_FishingBait_1_B",
        "name": "Fishing Bait (Simple) Schematic B",
        "typeA": "Material",
        "typeB": "Blueprint",
        "icon": "/assets/items/t_itemicon_material_blueprint.webp",
    },
    {
        "id": "Blueprint_Salvage_FishingBait_2_A",
        "name": "Fishing Bait (High Quality) Schematic A",
        "typeA": "Material",
        "typeB": "Blueprint",
        "icon": "/assets/items/t_itemicon_material_blueprint.webp",
    },
    {
        "id": "Blueprint_Salvage_FishingBait_2_B",
        "name": "Fishing Bait (High Quality) Schematic B",
        "typeA": "Material",
        "typeB": "Blueprint",
        "icon": "/assets/items/t_itemicon_material_blueprint.webp",
    },
    {
        "id": "Blueprint_Salvage_FishingBait_3_B",
        "name": "Fishing Bait (Deluxe) Schematic B",
        "typeA": "Material",
        "typeB": "Blueprint",
        "icon": "/assets/items/t_itemicon_material_blueprint.webp",
    },
    {
        "id": "Blueprint_Salvage_TreasureBoxKey01",
        "name": "Salvage Treasure Key Schematic",
        "typeA": "Material",
        "typeB": "Blueprint",
        "icon": "/assets/items/t_itemicon_salvage_treasureboxkey01.webp",
    },
]


def main() -> None:
    MANIFEST_DIR.mkdir(parents=True, exist_ok=True)
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    pal_index = index_dir("pals")
    npc_index = index_dir("npcs")
    item_index = index_dir("items")

    pal_fb_meta = asset_meta(PAL_FALLBACK)
    npc_fb_meta = asset_meta(NPC_FALLBACK)
    item_fb_meta = asset_meta(ITEM_FALLBACK)
    assert pal_fb_meta and npc_fb_meta and item_fb_meta, "Dedicated category fallback icons must exist on disk!"

    pals_entries: Dict[str, Any] = {}
    variant_to_base: Dict[str, str] = {}
    npcs_entries: Dict[str, Any] = {}
    items_entries: Dict[str, Any] = {}

    entities_map = dict(catalog.get("entities", {}))
    if "KingWhale" not in entities_map:
        entities_map["KingWhale"] = {
            "id": "KingWhale",
            "paldeckId": "#203",
            "name": "Neptilius",
            "kind": "pal",
            "sprite": "/assets/pals/kingwhale.webp",
        }

    for eid, info in sorted(entities_map.items()):
        kind = info.get("kind", "pal")
        is_npc = kind != "pal" or eid in RECLASSIFY_AS_NPC
        raw_sprite = info.get("sprite") or ""

        if is_npc:
            sprite, match_type, remote_url = resolve_npc_asset(eid, raw_sprite, npc_index)
            meta = asset_meta(sprite) or npc_fb_meta
            npcs_entries[eid] = {
                "id": eid,
                "name": info.get("name") or eid,
                "kind": "merchant" if kind == "merchant" else "npc",
                "sprite": sprite,
                "remoteUrl": remote_url,
                "matchType": match_type,
                "assetBytes": meta[0],
                "assetSha256": meta[1],
            }
        else:
            sprite, match_type, base_id, remote_url = resolve_pal_asset(eid, raw_sprite, pal_index)
            meta = asset_meta(sprite) or pal_fb_meta
            entry: Dict[str, Any] = {
                "id": eid,
                "name": info.get("name") or eid,
                "paldeckId": info.get("paldeckId") or "",
                "sprite": sprite,
                "remoteUrl": remote_url,
                "matchType": match_type,
                "assetBytes": meta[0],
                "assetSha256": meta[1],
            }
            if base_id:
                entry["baseId"] = base_id
                variant_to_base[eid] = base_id
            pals_entries[eid] = entry

    # Ensure every base Pal ID resolves deterministically for BOSS_*/PREDATOR_*/GYM_*/SUMMON_*/RAID_* save variants
    for eid, entry in list(pals_entries.items()):
        if "baseId" in entry:
            continue
        if _PREFIX_RE.match(eid):
            continue
        for prefix in ("BOSS_", "PREDATOR_", "GYM_", "SUMMON_", "RAID_"):
            vid = f"{prefix}{eid}"
            if vid not in pals_entries and vid not in variant_to_base:
                variant_to_base[vid] = eid

    all_items = list(catalog.get("items", []))
    seen_item_ids = {it.get("id") for it in all_items if it.get("id")}
    for extra_item in EXTRA_REAL_ITEMS:
        if extra_item["id"] not in seen_item_ids:
            all_items.append(extra_item)

    for item in sorted(all_items, key=lambda x: x.get("id", "")):
        iid = item.get("id")
        if not iid:
            continue
        icon, match_type, remote_url = resolve_item_asset(iid, item.get("icon") or "", item_index)
        meta = asset_meta(icon) or item_fb_meta
        items_entries[iid] = {
            "id": iid,
            "name": item.get("name") or iid,
            "typeA": item.get("typeA") or "",
            "typeB": item.get("typeB") or "",
            "icon": icon,
            "remoteUrl": remote_url,
            "matchType": match_type,
            "assetBytes": meta[0],
            "assetSha256": meta[1],
        }

    pals_manifest = {
        "schemaVersion": "1.0.0",
        "catalogVersion": "2026-12-28",
        "category": "pals",
        "sourceFile": "src/data/generatedCatalog.json",
        "fallbackIcon": PAL_FALLBACK,
        "fallbackBytes": pal_fb_meta[0],
        "fallbackSha256": pal_fb_meta[1],
        "count": len(pals_entries),
        "variantToBaseMap": variant_to_base,
        "entries": pals_entries,
    }
    npcs_manifest = {
        "schemaVersion": "1.0.0",
        "catalogVersion": "2026-12-28",
        "category": "npcs",
        "sourceFile": "src/data/generatedCatalog.json",
        "fallbackIcon": NPC_FALLBACK,
        "fallbackBytes": npc_fb_meta[0],
        "fallbackSha256": npc_fb_meta[1],
        "count": len(npcs_entries),
        "entries": npcs_entries,
    }
    items_manifest = {
        "schemaVersion": "1.0.0",
        "catalogVersion": "2026-12-28",
        "category": "items",
        "sourceFile": "src/data/generatedCatalog.json",
        "fallbackIcon": ITEM_FALLBACK,
        "fallbackBytes": item_fb_meta[0],
        "fallbackSha256": item_fb_meta[1],
        "count": len(items_entries),
        "entries": items_entries,
    }

    (MANIFEST_DIR / "pals.manifest.json").write_text(
        json.dumps(pals_manifest, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (MANIFEST_DIR / "npcs.manifest.json").write_text(
        json.dumps(npcs_manifest, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (MANIFEST_DIR / "items.manifest.json").write_text(
        json.dumps(items_manifest, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    print(
        f"Generated manifests: pals={len(pals_entries)} (variants={len(variant_to_base)}), "
        f"npcs={len(npcs_entries)}, items={len(items_entries)}"
    )


if __name__ == "__main__":
    main()
