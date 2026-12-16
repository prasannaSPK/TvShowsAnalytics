"""
Static Snapshot Exporter & Shared Analytical Query Service Helpers.

Provides reusable SQLite query helpers consumed by both the live REST API
(server/app.py) and static JSON snapshot export (dashboard/data/snapshot.json).
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "data" / "processed" / "tv_dw.db"
DQ_PATH = BASE_DIR / "data" / "processed" / "dq_report.json"
OUT_DIR = BASE_DIR / "dashboard" / "data"


def dict_factory(cursor: sqlite3.Cursor, row: tuple) -> Dict[str, Any]:
    return {col[0]: row[idx] for idx, col in enumerate(cursor.description)}


def get_conn(db_path: Path = DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = dict_factory
    return conn


def query_filters(conn: sqlite3.Connection) -> Dict[str, Any]:
    markets = conn.execute(
        "SELECT market_tg_code, market_name, tg_label, urban_rural_scope, universe_000s FROM dim_market_tg ORDER BY market_tg_key"
    ).fetchall()
    weeks = conn.execute(
        "SELECT week_key, barc_week, week_start_date, year, week_num, quarter, month_name, is_festive_week, is_ipl_season FROM dim_date ORDER BY week_start_date ASC"
    ).fetchall()
    genres = [
        r["genre"]
        for r in conn.execute("SELECT DISTINCT genre FROM dim_show ORDER BY genre").fetchall()
    ]
    channels = conn.execute(
        """
        SELECT c.channel_code, c.channel_name, c.distribution_type, b.broadcaster_name
        FROM dim_channel c
        JOIN dim_broadcaster b ON c.broadcaster_key = b.broadcaster_key
        ORDER BY c.channel_name
        """
    ).fetchall()
    shows = conn.execute(
        """
        SELECT s.show_code, s.show_name, c.channel_name, s.genre, s.air_time_slot, s.slot_band, s.status
        FROM dim_show s
        JOIN dim_channel c ON s.channel_key = c.channel_key
        ORDER BY s.show_name
        """
    ).fetchall()
    return {
        "markets": markets,
        "weeks": weeks,
        "genres": genres,
        "channels": channels,
        "shows": shows,
        "latest_week": weeks[-1]["barc_week"] if weeks else None,
    }


def query_overview(
    conn: sqlite3.Connection,
    market: str = "HSM_UR_2PLUS",
    week: Optional[str] = None,
    genre: str = "ALL",
    channel: str = "ALL",
) -> Dict[str, Any]:
    if not week:
        row = conn.execute("SELECT MAX(barc_week) AS w FROM dim_date").fetchone()
        week = row["w"]

    where_clauses = ["market_tg_code = ?", "barc_week = ?"]
    params: List[Any] = [market, week]
    if genre and genre != "ALL":
        where_clauses.append("genre = ?")
        params.append(genre)
    if channel and channel != "ALL":
        where_clauses.append("channel_name = ?")
        params.append(channel)
    where_sql = " AND ".join(where_clauses)

    leaderboard = conn.execute(
        f"""
        SELECT
            show_code, show_name, channel_name, distribution_type, broadcaster_name,
            genre, sub_genre, air_time_slot, slot_band, status,
            trp_rating, trp_4w_ma, trp_wow_delta, ama_000s, reach_000s,
            tsv_minutes, channel_share_pct, est_ad_revenue_cr,
            trp_rank_overall, trp_rank_genre, rank_change,
            is_special_event, event_tag
        FROM mart_top_shows_leaderboard
        WHERE {where_sql}
        ORDER BY trp_rating DESC, ama_000s DESC
        """,
        params,
    ).fetchall()

    # Sparkline history (last 12 weeks up to selected week) per show in filtered result
    top_codes = [r["show_code"] for r in leaderboard[:15]]
    sparklines: Dict[str, List[float]] = {}
    if top_codes:
        placeholders = ", ".join(["?"] * len(top_codes))
        spark_rows = conn.execute(
            f"""
            SELECT show_code, barc_week, trp_rating
            FROM mart_top_shows_leaderboard
            WHERE market_tg_code = ?
              AND week_start_date <= (SELECT week_start_date FROM dim_date WHERE barc_week = ?)
              AND show_code IN ({placeholders})
            ORDER BY week_start_date ASC
            """,
            [market, week] + top_codes,
        ).fetchall()
        for sr in spark_rows:
            sparklines.setdefault(sr["show_code"], []).append(sr["trp_rating"])
        for k in sparklines:
            sparklines[k] = sparklines[k][-12:]

    for item in leaderboard:
        item["sparkline"] = sparklines.get(item["show_code"], [])

    # 52-week trend for top 5 shows in current filter (or overall top 5 in market)
    top5_codes = [r["show_code"] for r in leaderboard[:5]]
    trend_series = []
    if top5_codes:
        placeholders = ", ".join(["?"] * len(top5_codes))
        trend_rows = conn.execute(
            f"""
            SELECT
                barc_week, week_start_date, show_code, show_name, channel_name,
                trp_rating, ama_000s, is_special_event, event_tag, is_ipl_season, is_festive_week
            FROM mart_top_shows_leaderboard
            WHERE market_tg_code = ?
              AND show_code IN ({placeholders})
            ORDER BY week_start_date ASC
            """,
            [market] + top5_codes,
        ).fetchall()
        by_show: Dict[str, Dict[str, Any]] = {}
        for tr in trend_rows:
            sc = tr["show_code"]
            if sc not in by_show:
                by_show[sc] = {
                    "show_code": sc,
                    "show_name": tr["show_name"],
                    "channel_name": tr["channel_name"],
                    "points": [],
                }
            by_show[sc]["points"].append({
                "barc_week": tr["barc_week"],
                "week_start_date": tr["week_start_date"],
                "trp_rating": tr["trp_rating"],
                "ama_000s": tr["ama_000s"],
                "is_special_event": tr["is_special_event"],
                "event_tag": tr["event_tag"],
                "is_ipl_season": tr["is_ipl_season"],
                "is_festive_week": tr["is_festive_week"],
            })
        trend_series = [by_show[c] for c in top5_codes if c in by_show]

    # Channel dominance for selected week & market
    channel_share = conn.execute(
        """
        SELECT
            channel_name, distribution_type, broadcaster_name,
            tracked_shows, channel_grp, grp_share_pct, avg_show_trp,
            total_ama_000s, weekly_ad_rev_cr
        FROM mart_channel_dominance
        WHERE market_tg_code = ? AND barc_week = ?
        ORDER BY channel_grp DESC
        """,
        [market, week],
    ).fetchall()

    # HHI concentration index on channel shares
    hhi_index = round(sum((c["grp_share_pct"] or 0.0) ** 2 for c in channel_share), 0)

    # Genre share for selected week
    genre_share = conn.execute(
        """
        SELECT
            genre,
            COUNT(*) AS show_count,
            ROUND(SUM(trp_rating), 2) AS total_grp,
            ROUND(AVG(trp_rating), 2) AS avg_trp,
            ROUND(SUM(ama_000s), 1) AS total_ama_000s
        FROM mart_top_shows_leaderboard
        WHERE market_tg_code = ? AND barc_week = ?
        GROUP BY genre
        ORDER BY total_grp DESC
        """,
        [market, week],
    ).fetchall()

    # Pay vs FTA split
    dist_split = conn.execute(
        """
        SELECT
            distribution_type,
            COUNT(*) AS show_count,
            ROUND(SUM(trp_rating), 2) AS total_grp,
            ROUND(SUM(ama_000s), 1) AS total_ama_000s,
            ROUND(AVG(tsv_minutes), 1) AS avg_tsv
        FROM mart_top_shows_leaderboard
        WHERE market_tg_code = ? AND barc_week = ?
        GROUP BY distribution_type
        """,
        [market, week],
    ).fetchall()

    # Top KPIs
    top_show = leaderboard[0] if leaderboard else None
    total_ama = round(sum(r["ama_000s"] for r in leaderboard), 1)
    total_grp = round(sum(r["trp_rating"] for r in leaderboard), 2)
    avg_tsv = round(
        sum(r["tsv_minutes"] for r in leaderboard) / len(leaderboard), 1
    ) if leaderboard else 0.0
    total_rev = round(sum(r["est_ad_revenue_cr"] for r in leaderboard), 2)
    leading_channel = channel_share[0] if channel_share else None

    return {
        "selected": {"market": market, "week": week, "genre": genre, "channel": channel},
        "kpis": {
            "top_show_name": top_show["show_name"] if top_show else "-",
            "top_show_channel": top_show["channel_name"] if top_show else "-",
            "top_show_trp": top_show["trp_rating"] if top_show else 0.0,
            "top_show_wow": top_show["trp_wow_delta"] if top_show else 0.0,
            "total_ama_millions": round(total_ama / 1000.0, 2),
            "total_grp": total_grp,
            "avg_tsv_minutes": avg_tsv,
            "weekly_ad_rev_cr": total_rev,
            "leading_channel": leading_channel["channel_name"] if leading_channel else "-",
            "leading_channel_share": leading_channel["grp_share_pct"] if leading_channel else 0.0,
            "hhi_index": hhi_index,
            "tracked_shows_count": len(leaderboard),
        },
        "leaderboard": leaderboard,
        "trend_series": trend_series,
        "channel_share": channel_share,
        "genre_share": genre_share,
        "distribution_split": dist_split,
    }


def query_shows_summary(
    conn: sqlite3.Connection,
    market: str = "HSM_UR_2PLUS",
    genre: str = "ALL",
    channel: str = "ALL",
) -> List[Dict[str, Any]]:
    where = ["market_tg_code = ?"]
    params: List[Any] = [market]
    if genre and genre != "ALL":
        where.append("genre = ?")
        params.append(genre)
    if channel and channel != "ALL":
        where.append("channel_name = ?")
        params.append(channel)

    return conn.execute(
        f"""
        SELECT * FROM mart_show_52w_summary
        WHERE {' AND '.join(where)}
        ORDER BY avg_trp DESC
        """,
        params,
    ).fetchall()


def query_shows_compare(
    conn: sqlite3.Connection,
    show_codes: List[str],
    market: str = "HSM_UR_2PLUS",
) -> Dict[str, Any]:
    if not show_codes:
        show_codes = ["SH_ANUPAMAA", "SH_YRKKH", "SH_TMKOC"]
    show_codes = show_codes[:5]
    placeholders = ", ".join(["?"] * len(show_codes))

    summaries = conn.execute(
        f"""
        SELECT * FROM mart_show_52w_summary
        WHERE market_tg_code = ? AND show_code IN ({placeholders})
        ORDER BY avg_trp DESC
        """,
        [market] + show_codes,
    ).fetchall()

    rows = conn.execute(
        f"""
        SELECT
            barc_week, week_start_date, show_code, show_name, channel_name,
            trp_rating, trp_4w_ma, ama_000s, reach_000s, tsv_minutes,
            trp_rank_overall, is_special_event, event_tag
        FROM mart_top_shows_leaderboard
        WHERE market_tg_code = ? AND show_code IN ({placeholders})
        ORDER BY week_start_date ASC
        """,
        [market] + show_codes,
    ).fetchall()

    series_map: Dict[str, Dict[str, Any]] = {}
    for r in rows:
        sc = r["show_code"]
        if sc not in series_map:
            series_map[sc] = {
                "show_code": sc,
                "show_name": r["show_name"],
                "channel_name": r["channel_name"],
                "points": [],
            }
        series_map[sc]["points"].append(r)

    return {
        "market": market,
        "summaries": summaries,
        "series": [series_map[c] for c in show_codes if c in series_map],
    }


def query_timeslots(conn: sqlite3.Connection, market: str = "HSM_UR_2PLUS") -> Dict[str, Any]:
    heatmap = conn.execute(
        """
        SELECT * FROM mart_timeslot_heatmap
        WHERE market_tg_code = ?
        ORDER BY air_time_slot ASC, avg_trp DESC
        """,
        [market],
    ).fetchall()

    slot_bands = conn.execute(
        """
        SELECT
            slot_band,
            COUNT(DISTINCT show_name) AS show_count,
            ROUND(AVG(avg_trp), 2) AS avg_trp,
            ROUND(MAX(peak_trp), 2) AS peak_trp,
            ROUND(AVG(avg_ama_000s), 1) AS avg_ama_000s
        FROM (
            SELECT
                sh.slot_band, sh.show_name,
                AVG(f.trp_rating) AS avg_trp,
                MAX(f.trp_rating) AS peak_trp,
                AVG(f.ama_000s) AS avg_ama_000s
            FROM fact_weekly_viewership f
            JOIN dim_show sh ON f.show_key = sh.show_key
            JOIN dim_market_tg mk ON f.market_tg_key = mk.market_tg_key
            WHERE mk.market_tg_code = ?
            GROUP BY sh.slot_band, sh.show_name
        )
        GROUP BY slot_band
        ORDER BY avg_trp DESC
        """,
        [market],
    ).fetchall()

    channel_trends = conn.execute(
        """
        SELECT
            barc_week, week_start_date, channel_name, grp_share_pct, channel_grp
        FROM mart_channel_dominance
        WHERE market_tg_code = ?
        ORDER BY week_start_date ASC, channel_grp DESC
        """,
        [market],
    ).fetchall()

    return {
        "market": market,
        "heatmap": heatmap,
        "slot_bands": slot_bands,
        "channel_trends": channel_trends,
    }


def query_demographics(conn: sqlite3.Connection) -> Dict[str, Any]:
    skew_rows = conn.execute(
        """
        SELECT * FROM mart_market_demographic_profile
        ORDER BY hsm_ur_trp DESC
        """
    ).fetchall()

    broadcaster_roi = conn.execute(
        """
        SELECT * FROM mart_broadcaster_roi
        WHERE market_tg_code = 'HSM_UR_2PLUS'
        ORDER BY annual_est_ad_rev_cr DESC
        """
    ).fetchall()

    market_totals = conn.execute(
        """
        SELECT
            mk.market_tg_code,
            mk.market_name,
            mk.tg_label,
            mk.universe_000s,
            ROUND(AVG(f.trp_rating), 2) AS avg_trp,
            ROUND(SUM(f.ama_000s) / 52.0, 1) AS avg_weekly_ama_000s,
            ROUND(AVG(f.tsv_minutes), 1) AS avg_tsv_mins
        FROM fact_weekly_viewership f
        JOIN dim_market_tg mk ON f.market_tg_key = mk.market_tg_key
        GROUP BY mk.market_tg_code, mk.market_name, mk.tg_label, mk.universe_000s
        ORDER BY mk.universe_000s DESC
        """
    ).fetchall()

    return {
        "urban_rural_skew": skew_rows,
        "broadcaster_roi": broadcaster_roi,
        "market_totals": market_totals,
    }


def query_governance(conn: sqlite3.Connection, dq_path: Path = DQ_PATH) -> Dict[str, Any]:
    dq_report = json.loads(dq_path.read_text(encoding="utf-8")) if dq_path.exists() else {}

    schema_tables = [
        "bronze_weekly_ratings",
        "silver_weekly_ratings",
        "silver_quarantine_ratings",
        "dim_date",
        "dim_broadcaster",
        "dim_channel",
        "dim_show",
        "dim_market_tg",
        "fact_weekly_viewership",
        "mart_top_shows_leaderboard",
        "mart_show_52w_summary",
        "mart_channel_dominance",
        "mart_timeslot_heatmap",
        "mart_market_demographic_profile",
        "mart_broadcaster_roi",
    ]
    catalog = []
    for tbl in schema_tables:
        cols = conn.execute(f"PRAGMA table_info('{tbl}')").fetchall()
        cnt = conn.execute(f"SELECT COUNT(*) AS cnt FROM {tbl}").fetchone()["cnt"]
        layer = (
            "Bronze" if tbl.startswith("bronze_")
            else "Silver" if tbl.startswith("silver_")
            else "Gold Mart" if tbl.startswith("mart_")
            else "Gold Star"
        )
        catalog.append({
            "table_name": tbl,
            "layer": layer,
            "row_count": cnt,
            "columns": [{"name": c["name"], "type": c["type"] or "TEXT", "pk": bool(c["pk"])} for c in cols],
        })

    preset_queries = [
        {
            "title": "Top 10 Shows (Latest Week, HSM U+R)",
            "sql": (
                "SELECT trp_rank_overall AS rank, show_name, channel_name, genre, air_time_slot,\n"
                "       trp_rating, trp_4w_ma, trp_wow_delta, ama_000s, tsv_minutes\n"
                "FROM mart_top_shows_leaderboard\n"
                "WHERE market_tg_code = 'HSM_UR_2PLUS'\n"
                "  AND barc_week = (SELECT MAX(barc_week) FROM dim_date)\n"
                "ORDER BY trp_rank_overall ASC\n"
                "LIMIT 10;"
            ),
        },
        {
            "title": "Urban vs Rural Skew Extremes",
            "sql": (
                "SELECT show_name, channel_name, distribution_type,\n"
                "       hsm_urban_trp, hsm_rural_trp, urban_skew_index\n"
                "FROM mart_market_demographic_profile\n"
                "ORDER BY urban_skew_index DESC;"
            ),
        },
        {
            "title": "IPL Impact on Hindi GEC Prime Time",
            "sql": (
                "SELECT CASE WHEN d.is_ipl_season = 1 THEN 'IPL Weeks (W13-W21)' ELSE 'Non-IPL Weeks' END AS period,\n"
                "       COUNT(*) AS obs,\n"
                "       ROUND(AVG(f.trp_rating), 2) AS avg_gec_trp,\n"
                "       ROUND(AVG(f.ama_000s), 1) AS avg_ama_000s\n"
                "FROM fact_weekly_viewership f\n"
                "JOIN dim_date d ON f.week_key = d.week_key\n"
                "JOIN dim_show s ON f.show_key = s.show_key\n"
                "JOIN dim_market_tg m ON f.market_tg_key = m.market_tg_key\n"
                "WHERE m.market_tg_code = 'HSM_UR_2PLUS' AND s.genre = 'Drama'\n"
                "GROUP BY d.is_ipl_season;"
            ),
        },
        {
            "title": "52-Week Consistency & Revenue Leaders",
            "sql": (
                "SELECT show_name, channel_name, avg_trp, peak_trp, consistency_score,\n"
                "       total_ad_revenue_cr, best_rank\n"
                "FROM mart_show_52w_summary\n"
                "WHERE market_tg_code = 'HSM_UR_2PLUS'\n"
                "ORDER BY total_ad_revenue_cr DESC\n"
                "LIMIT 12;"
            ),
        },
    ]

    return {
        "dq_report": dq_report,
        "catalog": catalog,
        "preset_queries": preset_queries,
    }


def export_static_bundle(db_path: Path = DB_PATH, dq_path: Path = DQ_PATH, out_dir: Path = OUT_DIR) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    conn = get_conn(db_path)
    try:
        filters = query_filters(conn)
        latest_week = filters["latest_week"]
        bundle = {
            "filters": filters,
            "overview": query_overview(conn, market="HSM_UR_2PLUS", week=latest_week),
            "shows_summary": query_shows_summary(conn, market="HSM_UR_2PLUS"),
            "compare_default": query_shows_compare(conn, ["SH_ANUPAMAA", "SH_YRKKH", "SH_UDNE", "SH_TMKOC"], "HSM_UR_2PLUS"),
            "timeslots": query_timeslots(conn, "HSM_UR_2PLUS"),
            "demographics": query_demographics(conn),
            "governance": query_governance(conn, dq_path),
        }
        out_path = out_dir / "snapshot.json"
        out_path.write_text(json.dumps(bundle, indent=2), encoding="utf-8")
        return out_path
    finally:
        conn.close()


if __name__ == "__main__":
    p = export_static_bundle()
    print(f"Exported static dashboard snapshot to {p}")
