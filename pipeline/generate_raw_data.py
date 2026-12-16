"""
Deterministic Raw Data Generator for Indian Television Viewership Analytics.

Simulates 52 broadcast weeks (BARC-style W51 2025 -> W50 2026) across 24 flagship
Indian TV shows, 10 channels, 6 broadcasters, and 4 Market/TG segments, including
realistic seasonal effects (IPL, Diwali/Festive Mahasangam, Weekend Finales)
and controlled raw data anomalies for the Silver cleansing layer to handle.
"""

from __future__ import annotations

import csv
import datetime as dt
import math
import os
import random
from pathlib import Path
from typing import Dict, List

SEED = 42
BASE_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = BASE_DIR / "data" / "raw"

BROADCASTERS = [
    ("JIOSTAR", "JioStar Network", "Reliance-Disney JV", "Mumbai"),
    ("SONY", "Sony Pictures Networks India", "Culver Max Entertainment", "Mumbai"),
    ("ZEE", "Zee Entertainment Enterprises", "ZEEL Group", "Mumbai"),
    ("DANGAL", "Enterr10 Television", "Enterr10 Media", "Mumbai"),
    ("SUNTV", "Sun TV Network", "Sun Group", "Chennai"),
    ("PRASAR", "Prasar Bharati", "Public Broadcaster", "New Delhi"),
]

CHANNELS = [
    # code, name, broadcaster_code, language, dist_type, primary_genre, base_10sec_rate_inr
    ("STAR_PLUS", "Star Plus", "JIOSTAR", "Hindi", "Pay", "Hindi GEC", 145000),
    ("COLORS", "Colors", "JIOSTAR", "Hindi", "Pay", "Hindi GEC", 118000),
    ("SONY_SAB", "Sony SAB", "SONY", "Hindi", "Pay", "Comedy & Sitcom", 102000),
    ("SONY_SET", "Sony SET", "SONY", "Hindi", "Pay", "Reality & Crime", 112000),
    ("ZEE_TV", "Zee TV", "ZEE", "Hindi", "Pay", "Hindi GEC", 96000),
    ("DANGAL_TV", "Dangal TV", "DANGAL", "Hindi", "FTA", "Hindi GEC", 48000),
    ("SUN_TV", "Sun TV", "SUNTV", "Tamil", "Pay", "Regional GEC", 128000),
    ("STAR_SPORTS_1H", "Star Sports 1 Hindi", "JIOSTAR", "Hindi", "Pay", "Sports", 310000),
    ("ZEE_ANMOL", "Zee Anmol", "ZEE", "Hindi", "FTA", "Hindi GEC", 34000),
    ("DD_NATIONAL", "DD National", "PRASAR", "Hindi", "FTA", "Classics & Public", 28000),
]

# (show_code, show_name, channel_code, genre, sub_genre, air_time_slot, slot_band,
#  production_house, launch_year, is_weekend_only, status, base_trp, urban_bias, volatility, duration_mins)
SHOWS = [
    ("SH_ANUPAMAA", "Anupamaa", "STAR_PLUS", "Drama", "Family Drama", "22:00", "Late Prime", "Director's Kut Productions", 2020, 0, "Running", 2.48, 1.06, 0.06, 30),
    ("SH_YRKKH", "Yeh Rishta Kya Kehlata Hai", "STAR_PLUS", "Drama", "Family Drama", "21:30", "Prime Time", "Director's Kut Productions", 2009, 0, "Running", 2.26, 1.04, 0.06, 30),
    ("SH_UDNE", "Udne Ki Aasha", "STAR_PLUS", "Drama", "Social Drama", "21:00", "Prime Time", "Rolling Tales Production", 2024, 0, "Running", 2.18, 0.98, 0.08, 30),
    ("SH_GHKPM", "Ghum Hai Kisikey Pyaar Meiin", "STAR_PLUS", "Drama", "Romance Drama", "20:00", "Prime Time", "Cockcrow & Shaika", 2020, 0, "Running", 2.04, 1.03, 0.07, 30),
    ("SH_JHANAK", "Jhanak", "STAR_PLUS", "Drama", "Melodrama", "22:30", "Late Prime", "Magic Moments Motion", 2023, 0, "Running", 1.92, 1.01, 0.08, 30),
    ("SH_ADV_ANJALI", "Advocate Anjali Awasthi", "STAR_PLUS", "Drama", "Legal Drama", "20:30", "Prime Time", "Blues Production", 2024, 0, "Running", 1.84, 1.08, 0.07, 30),
    ("SH_TMKOC", "Taarak Mehta Ka Ooltah Chashmah", "SONY_SAB", "Comedy", "Family Sitcom", "20:30", "Prime Time", "Neela Film Productions", 2008, 0, "Running", 1.89, 1.18, 0.04, 30),
    ("SH_WAGLE", "Wagle Ki Duniya", "SONY_SAB", "Comedy", "Slice of Life", "21:00", "Prime Time", "Hats Off Productions", 2021, 0, "Running", 1.24, 1.26, 0.05, 30),
    ("SH_MANGAL", "Mangal Lakshmi", "COLORS", "Drama", "Family Drama", "21:00", "Prime Time", "Panorama Entertainment", 2024, 0, "Running", 1.64, 1.07, 0.07, 30),
    ("SH_PARINEETII", "Parineetii", "COLORS", "Drama", "Romance Drama", "19:30", "Early Prime", "Balaji Telefilms", 2022, 0, "Running", 1.46, 0.99, 0.07, 30),
    ("SH_SHIV_SHAKTI", "Shiv Shakti - Tap Tyaag Tandav", "COLORS", "Mythological", "Epic Mythology", "20:00", "Prime Time", "Swastik Productions", 2023, 0, "Running", 1.54, 0.91, 0.07, 30),
    ("SH_LAUGHTER_CHEFS", "Laughter Chefs Unlimited", "COLORS", "Reality", "Celebrity Comedy", "21:30", "Weekend Prime", "Optimystix Entertainment", 2024, 1, "Seasonal", 1.82, 1.22, 0.11, 75),
    ("SH_BIGG_BOSS", "Bigg Boss Weekend Ka Vaar", "COLORS", "Reality", "Unscripted Reality", "21:30", "Weekend Prime", "Endemol Shine India", 2006, 1, "Seasonal", 2.08, 1.28, 0.14, 90),
    ("SH_KBC", "Kaun Banega Crorepati", "SONY_SET", "Reality", "Quiz Game Show", "21:00", "Prime Time", "Studio Next", 2000, 0, "Seasonal", 1.58, 1.32, 0.10, 60),
    ("SH_INDIAN_IDOL", "Indian Idol", "SONY_SET", "Reality", "Music Talent", "20:00", "Weekend Prime", "Fremantle India", 2004, 1, "Seasonal", 1.44, 1.24, 0.11, 75),
    ("SH_CID", "CID (New Season)", "SONY_SET", "Crime & Thriller", "Procedural Crime", "22:00", "Weekend Prime", "Fireworks Productions", 2024, 1, "Running", 1.38, 1.19, 0.09, 60),
    ("SH_BHAGYA", "Bhagya Lakshmi", "ZEE_TV", "Drama", "Family Drama", "20:30", "Prime Time", "Balaji Telefilms", 2021, 0, "Running", 1.45, 0.97, 0.07, 30),
    ("SH_KUNDALI", "Kundali Bhagya", "ZEE_TV", "Drama", "Family Drama", "21:30", "Prime Time", "Balaji Telefilms", 2017, 0, "Running", 1.37, 0.96, 0.07, 30),
    ("SH_VASUDHA", "Vasudha", "ZEE_TV", "Drama", "Social Drama", "22:00", "Late Prime", "Arvind Babbal Productions", 2024, 0, "Running", 1.29, 0.94, 0.08, 30),
    ("SH_MANN_ATI", "Mann Atisundar", "DANGAL_TV", "Drama", "Social Drama", "20:30", "Prime Time", "Panorama Entertainment", 2023, 0, "Running", 1.72, 0.58, 0.08, 30),
    ("SH_NATH", "Nath - Krishna Aur Gauri Ki Kahani", "DANGAL_TV", "Drama", "Rural Drama", "20:00", "Prime Time", "Shakuntalam Telefilms", 2021, 0, "Running", 1.42, 0.55, 0.08, 30),
    ("SH_KAYAL", "Kayal", "SUN_TV", "Regional GEC", "Tamil Family Drama", "19:30", "Early Prime", "Vision Time India", 2021, 0, "Running", 1.96, 1.05, 0.05, 30),
    ("SH_SINGAPENNE", "Singapenne", "SUN_TV", "Regional GEC", "Tamil Social Drama", "20:00", "Prime Time", "Global Villagers", 2023, 0, "Running", 1.88, 0.96, 0.05, 30),
    ("SH_IPL_LIVE", "TATA IPL Live (Hindi)", "STAR_SPORTS_1H", "Sports", "Live Cricket", "19:30", "Early Prime", "JioStar Sports", 2008, 0, "Event", 3.45, 1.15, 0.15, 180),
]

MARKETS = [
    # code, market_name, tg_label, urban_rural_scope, universe_000s
    ("HSM_UR_2PLUS", "HSM (Urban + Rural)", "2+ Years All", "Combined", 685000),
    ("HSM_URBAN_15ABC", "HSM Urban", "15+ NCCS ABC", "Urban", 245000),
    ("HSM_RURAL_2PLUS", "HSM Rural", "2+ Years All", "Rural", 440000),
    ("ALL_INDIA_2PLUS", "All India", "2+ Years All", "National", 910000),
]


def build_weeks() -> List[Dict]:
    """Generate 52 consecutive BARC broadcast weeks ending 2026-W50."""
    start_monday = dt.date(2025, 12, 15)  # 2025-W51
    weeks = []
    for idx in range(52):
        wk_start = start_monday + dt.timedelta(days=idx * 7)
        iso_year, iso_week, _ = wk_start.isocalendar()
        barc_week = f"{iso_year}-W{iso_week:02d}"
        quarter = (wk_start.month - 1) // 3 + 1
        # Festive weeks (New Year, Holi W10, Independence W33, Navratri/Diwali W41-W45)
        is_festive = 1 if (iso_week in {1, 10, 33, 41, 42, 43, 44, 45, 52}) else 0
        # IPL window: late March to late May (~W13 to W21 of 2026)
        is_ipl = 1 if (iso_year == 2026 and 13 <= iso_week <= 21) else 0
        weeks.append({
            "week_seq": idx + 1,
            "barc_week": barc_week,
            "year": iso_year,
            "week_num": iso_week,
            "quarter": quarter,
            "month_name": wk_start.strftime("%b"),
            "week_start_date": wk_start.isoformat(),
            "is_festive_week": is_festive,
            "is_ipl_season": is_ipl,
        })
    return weeks


def compute_trp(rng: random.Random, show, week_info, market_code: str, week_seq: int) -> tuple:
    """Compute realistic weekly TRP and event tag for a (show, week, market)."""
    (
        show_code, _, channel_code, genre, _, _, _, _, _, _, status,
        base_trp, urban_bias, volatility, _
    ) = show

    is_ipl_week = week_info["is_ipl_season"] == 1
    is_festive = week_info["is_festive_week"] == 1
    iso_week = week_info["week_num"]

    # Seasonal availability for Event / Seasonal shows
    if show_code == "SH_IPL_LIVE" and not is_ipl_week:
        return None, 0, ""
    if show_code == "SH_BIGG_BOSS" and not (iso_week >= 40 or iso_week <= 5):
        return None, 0, ""
    if show_code == "SH_KBC" and not (32 <= iso_week <= 50):
        return None, 0, ""

    # Underlying organic trend over the 52 weeks
    trend = 0.0
    if show_code == "SH_UDNE":
        trend = 0.0065 * week_seq  # rising star
    elif show_code == "SH_ANUPAMAA":
        trend = 0.08 * math.sin(week_seq / 6.0)
    elif show_code == "SH_TMKOC":
        trend = 0.03 * math.cos(week_seq / 8.0)
    elif show_code == "SH_KUNDALI":
        trend = -0.003 * week_seq  # gentle aging drift
    else:
        trend = 0.05 * math.sin((week_seq + hash(show_code) % 7) / 7.0)

    trp = base_trp + trend

    # IPL cannibalization on GEC prime time (especially male/urban & 19:30-22:30 slots)
    if is_ipl_week and genre != "Sports":
        if channel_code in ("STAR_PLUS", "COLORS", "SONY_SET"):
            trp *= 0.89
        elif channel_code != "SUN_TV":
            trp *= 0.94

    # Event spikes
    is_event = 0
    event_tag = ""
    if show_code == "SH_IPL_LIVE" and iso_week == 21:
        trp *= 1.38
        is_event = 1
        event_tag = "IPL Grand Final"
    elif show_code == "SH_BIGG_BOSS" and iso_week in (4, 5):
        trp *= 1.32
        is_event = 1
        event_tag = "Grand Finale Week"
    elif show_code == "SH_LAUGHTER_CHEFS" and iso_week in (28, 44):
        trp *= 1.24
        is_event = 1
        event_tag = "Celebrity Mega Episode"
    elif is_festive and genre == "Drama" and rng.random() < 0.25:
        trp *= 1.14
        is_event = 1
        event_tag = "Festive Mahasangam"
    elif show_code == "SH_ANUPAMAA" and week_seq in (18, 39):
        trp *= 1.18
        is_event = 1
        event_tag = "High-Voltage Twist Track"

    # Market & TG multipliers
    if market_code == "HSM_URBAN_15ABC":
        trp *= urban_bias
    elif market_code == "HSM_RURAL_2PLUS":
        rural_mult = 2.0 - urban_bias  # inverse of urban bias
        trp *= max(0.55, rural_mult)
    elif market_code == "ALL_INDIA_2PLUS":
        # Regional Sun TV gets boost in All India, Hindi GEC dilutes slightly across non-HSM
        if channel_code == "SUN_TV":
            trp *= 1.18
        else:
            trp *= 0.82
    else:  # HSM_UR_2PLUS
        if channel_code == "SUN_TV":
            # Sun TV has minimal HSM audience compared to All India
            trp *= 0.18

    # Random weekly noise
    trp *= rng.gauss(1.0, volatility * 0.55)
    trp = round(max(0.12, trp), 2)
    return trp, is_event, event_tag


def generate() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    rng = random.Random(SEED)
    weeks = build_weeks()

    # 1. raw_broadcasters_master.csv
    with open(RAW_DIR / "raw_broadcasters_master.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["broadcaster_code", "broadcaster_name", "parent_group", "hq_city"])
        w.writerows(BROADCASTERS)

    # 2. raw_channels_master.csv (inject subtle whitespace noise for Silver to clean)
    channel_rate_map: Dict[str, int] = {}
    with open(RAW_DIR / "raw_channels_master.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["channel_code", "channel_name", "broadcaster_code", "language", "distribution_type", "primary_genre", "base_10sec_rate_inr"])
        for idx, ch in enumerate(CHANNELS):
            row = list(ch)
            channel_rate_map[ch[0]] = ch[6]
            if idx in (1, 4):
                row[1] = f"  {row[1]} "  # messy whitespace
            if idx == 5:
                row[4] = "fta"  # lowercase to standardize in Silver
            w.writerow(row)

    # 3. raw_shows_master.csv
    show_meta_map = {}
    with open(RAW_DIR / "raw_shows_master.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow([
            "show_code", "show_name", "channel_code", "genre", "sub_genre",
            "air_time_slot", "slot_band", "production_house", "launch_year",
            "is_weekend_only", "status", "duration_mins"
        ])
        for idx, sh in enumerate(SHOWS):
            show_meta_map[sh[0]] = sh
            row = [sh[0], sh[1], sh[2], sh[3], sh[4], sh[5], sh[6], sh[7], sh[8], sh[9], sh[10], sh[14]]
            if idx in (0, 6):
                row[1] = f" {row[1]}  "  # whitespace anomaly
            w.writerow(row)

    # 4. raw_markets_master.csv
    with open(RAW_DIR / "raw_markets_master.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["market_tg_code", "market_name", "tg_label", "urban_rural_scope", "universe_000s"])
        w.writerows(MARKETS)

    # 5. raw_weeks_calendar.csv
    with open(RAW_DIR / "raw_weeks_calendar.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["barc_week", "year", "week_num", "quarter", "month_name", "week_start_date", "is_festive_week", "is_ipl_season"])
        for wk in weeks:
            w.writerow([
                wk["barc_week"], wk["year"], wk["week_num"], wk["quarter"],
                wk["month_name"], wk["week_start_date"], wk["is_festive_week"], wk["is_ipl_season"]
            ])

    # 6. raw_weekly_ratings.csv
    rating_rows = []
    for wk in weeks:
        for sh in SHOWS:
            show_code = sh[0]
            channel_code = sh[2]
            duration_mins = sh[14]
            is_weekend = sh[9]
            base_rate = channel_rate_map[channel_code]

            for m_code, _, _, _, universe_000s in MARKETS:
                trp, is_event, event_tag = compute_trp(rng, sh, wk, m_code, wk["week_seq"])
                if trp is None:
                    continue

                ama_000s = round((trp / 100.0) * universe_000s, 1)
                # Reach is typically 2.1x - 3.6x AMA depending on appointment viewing
                reach_mult = rng.uniform(2.15, 2.95) if sh[3] == "Drama" else rng.uniform(2.6, 3.8)
                reach_000s = round(ama_000s * reach_mult, 1)
                weekly_episodes = 2 if is_weekend else 6
                total_telecast_mins = duration_mins * weekly_episodes
                tsv_minutes = round((ama_000s * total_telecast_mins) / max(reach_000s, 1.0), 1)

                # Channel share % during slot
                slot_share_base = min(48.0, max(4.5, trp * rng.uniform(9.5, 13.0)))
                channel_share_pct = round(slot_share_base, 2)

                # Estimated weekly ad revenue (INR Crores) based on HSM U+R or All-India scale
                # 10-sec spot units per episode ~ 48 (8 mins ad inventory per 30m)
                spots_per_week = weekly_episodes * (duration_mins / 30.0) * 48
                demand_mult = max(0.55, trp / 1.4)
                est_ad_rev_cr = round((base_rate * spots_per_week * demand_mult) / 10_000_000, 2)

                rating_rows.append([
                    wk["barc_week"], show_code, channel_code, m_code,
                    trp, ama_000s, reach_000s, tsv_minutes,
                    channel_share_pct, est_ad_rev_cr, is_event, event_tag
                ])

    # Inject controlled dirty data cases for Silver & DQ verification:
    # A) 15 missing tsv_minutes (empty string) -> Silver imputes them
    for idx in rng.sample(range(len(rating_rows)), 15):
        rating_rows[idx][7] = ""

    # B) 10 exact duplicate rows -> Silver deduplicates them
    dups = [list(rating_rows[i]) for i in range(0, 100, 10)]
    rating_rows.extend(dups)

    # C) 3 out-of-range corrupted records -> Silver quarantines them
    rating_rows.append(["2026-W20", "SH_ANUPAMAA", "STAR_PLUS", "HSM_UR_2PLUS", -0.85, -5822.0, 12000.0, 22.0, 18.0, 4.1, 0, "CORRUPT_NEG"])
    rating_rows.append(["2026-W21", "SH_TMKOC", "SONY_SAB", "HSM_UR_2PLUS", 99.4, 680890.0, 700000.0, 30.0, 99.0, 99.0, 0, "CORRUPT_SPIKE"])
    rating_rows.append(["2026-W22", "SH_UNKNOWN_X", "STAR_PLUS", "HSM_UR_2PLUS", 1.5, 10275.0, 25000.0, 21.0, 14.0, 2.2, 0, "ORPHAN_SHOW"])

    with open(RAW_DIR / "raw_weekly_ratings.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow([
            "barc_week", "show_code", "channel_code", "market_tg_code",
            "trp_rating", "ama_000s", "reach_000s", "tsv_minutes",
            "channel_share_pct", "est_ad_revenue_cr", "is_special_event", "event_tag"
        ])
        w.writerows(rating_rows)

    print(f"Generated raw dataset in {RAW_DIR}: {len(rating_rows)} rating rows across {len(weeks)} weeks & {len(SHOWS)} shows.")


if __name__ == "__main__":
    generate()
