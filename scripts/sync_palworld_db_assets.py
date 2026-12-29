#!/usr/bin/env python3
"""
Download verified Pal, NPC, and Item icon assets from https://www.palworld-db.com/
for any catalog entries currently missing bundled local images.
"""
from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from pathlib import Path
from typing import Dict, List, Tuple

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT / "public"
CATALOG_PATH = ROOT / "src" / "data" / "generatedCatalog.json"

PALWORLD_DB_ORIGIN = "https://www.palworld-db.com"
USER_AGENT = "Mozilla/5.0 (compatible; PalStudioAssetSync/1.0)"

PAL_IDS_TO_SYNC: List[Tuple[str, str]] = [
    ("WhiteTiger", "whitetiger.png"),
    ("WhiteTiger_Ground", "whitetiger_ground.png"),
    ("WingGolem", "winggolem.png"),
    ("WingGolem_Fire", "winggolem_fire.png"),
    ("Yeti", "yeti.png"),
    ("Yeti_Grass", "yeti_grass.png"),
    ("KingWhale", "kingwhale.png"),
    ("ClownRabbit", "clownrabbit.png"),
    ("LizardMan", "lizardman.png"),
    ("GhostDragon", "ghostdragon.png"),
    ("GhostDragon_Fire", "ghostdragon_fire.png"),
    ("FoxExorcist", "foxexorcist.png"),
]

ITEM_URLS_TO_SYNC: List[Tuple[str, str]] = [
    (
        f"{PALWORLD_DB_ORIGIN}/items/T_icon_item_BossDefeatReward_FoxExorcist.png",
        "t_icon_item_bossdefeatreward_foxexorcist.png",
    ),
]

NPC_FILES: List[str] = [
    "BOSS_NPC_Believer.png",
    "BOSS_NPC_Believer_Fat.png",
    "BOSS_NPC_DarkTrader.png",
    "BOSS_NPC_Female.png",
    "BOSS_NPC_Female_DesertPeople.png",
    "BOSS_NPC_Female_Soldier.png",
    "BOSS_NPC_FireCult.png",
    "BOSS_NPC_Hunter.png",
    "BOSS_NPC_Hunter_Fat.png",
    "BOSS_NPC_Male.png",
    "BOSS_NPC_Male_DesertPeople.png",
    "BOSS_NPC_Male_Ninja.png",
    "BOSS_NPC_Male_NinjaElite.png",
    "BOSS_NPC_Male_Scientist.png",
    "BOSS_NPC_Male_Soldier.png",
    "BOSS_NPC_Police.png",
    "BOSS_NPC_Police_Old.png",
    "BOSS_NPC_Viking.png",
    "BOSS_NPC_VikingElite.png",
]


def download_file(url: str, dest: Path) -> bool:
    if dest.is_file() and dest.stat().st_size > 0:
        return True
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = resp.read()
            if resp.status == 200 and len(data) > 100:
                dest.write_bytes(data)
                return True
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        print(f"  WARN: Failed {url}: {exc}")
    return False


def main() -> None:
    pals_dir = PUBLIC_DIR / "assets" / "pals"
    items_dir = PUBLIC_DIR / "assets" / "items"
    npcs_dir = PUBLIC_DIR / "assets" / "npcs"

    ok_pals = 0
    for pal_id, out_name in PAL_IDS_TO_SYNC:
        dest = pals_dir / out_name
        # Keep existing .webp if already present, only download .png when missing
        webp_alt = pals_dir / out_name.replace(".png", ".webp")
        if webp_alt.is_file() and webp_alt.stat().st_size > 0:
            ok_pals += 1
            continue
        if download_file(f"{PALWORLD_DB_ORIGIN}/pals/{pal_id}.png", dest):
            ok_pals += 1

    ok_items = 0
    for url, out_name in ITEM_URLS_TO_SYNC:
        if download_file(url, items_dir / out_name):
            ok_items += 1

    ok_npcs = 0
    for fname in NPC_FILES:
        if download_file(f"{PALWORLD_DB_ORIGIN}/icons/npc/{fname}", npcs_dir / fname.lower()):
            ok_npcs += 1

    # Verify any remaining catalog items missing on disk and attempt /items/<basename>.png
    if CATALOG_PATH.is_file():
        catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
        for item in catalog.get("items", []):
            icon = item.get("icon") or ""
            if not icon or "unknown" in icon.lower():
                continue
            disk = PUBLIC_DIR / icon.lstrip("/")
            if disk.is_file() and disk.stat().st_size > 0:
                continue
            png_alt = disk.with_suffix(".png")
            if png_alt.is_file() and png_alt.stat().st_size > 0:
                continue
            iid = item.get("id", "")
            for candidate in (
                f"T_itemicon_{iid}.png",
                f"T_icon_item_{iid}.png",
            ):
                if download_file(f"{PALWORLD_DB_ORIGIN}/items/{candidate}", png_alt):
                    ok_items += 1
                    break

    print(
        f"Synced palworld-db.com assets: pals={ok_pals}/{len(PAL_IDS_TO_SYNC)}, "
        f"items={ok_items}, npcs={ok_npcs}/{len(NPC_FILES)}"
    )


if __name__ == "__main__":
    main()
