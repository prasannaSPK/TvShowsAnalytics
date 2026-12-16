"""
Automated Data Quality (DQ) Audit Framework for the Indian TV Data Warehouse.

Evaluates Completeness, Uniqueness, Referential Integrity, Range Validity,
Standardization, and Bronze->Silver->Gold Reconciliation checks, producing
a structured audit report at data/processed/dq_report.json.
"""

from __future__ import annotations

import datetime as dt
import json
import sqlite3
from pathlib import Path
from typing import Any, Dict, List

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "data" / "processed" / "tv_dw.db"
REPORT_PATH = BASE_DIR / "data" / "processed" / "dq_report.json"


def run_check(
    conn: sqlite3.Connection,
    check_id: str,
    category: str,
    layer: str,
    description: str,
    sql: str,
    expect_zero_violations: bool = True,
    min_expected: int = 1,
) -> Dict[str, Any]:
    val = conn.execute(sql).fetchone()[0]
    if expect_zero_violations:
        passed = (val == 0)
        detail = f"{val} violations found"
    else:
        passed = (val >= min_expected)
        detail = f"Observed count: {val:,} (min expected: {min_expected:,})"

    return {
        "check_id": check_id,
        "category": category,
        "layer": layer,
        "description": description,
        "status": "PASS" if passed else "FAIL",
        "observed_value": val,
        "detail": detail,
    }


def run_dq_audit(db_path: Path = DB_PATH, report_path: Path = REPORT_PATH) -> Dict[str, Any]:
    conn = sqlite3.connect(str(db_path))
    try:
        checks: List[Dict[str, Any]] = [
            run_check(
                conn, "DQ-01", "Completeness", "Gold",
                "dim_show populated with all active/seasonal shows",
                "SELECT COUNT(*) FROM dim_show",
                expect_zero_violations=False, min_expected=20,
            ),
            run_check(
                conn, "DQ-02", "Completeness", "Gold",
                "dim_date spans full 52-week broadcast calendar",
                "SELECT COUNT(*) FROM dim_date",
                expect_zero_violations=False, min_expected=52,
            ),
            run_check(
                conn, "DQ-03", "Completeness", "Gold",
                "Zero NULLs in critical Gold fact measures (TRP, AMA, Reach, TSV)",
                """
                SELECT COUNT(*) FROM fact_weekly_viewership
                WHERE trp_rating IS NULL OR ama_000s IS NULL
                   OR reach_000s IS NULL OR tsv_minutes IS NULL
                """,
            ),
            run_check(
                conn, "DQ-04", "Uniqueness", "Gold",
                "Composite grain (week_key, show_key, market_tg_key) is strictly unique",
                """
                SELECT COUNT(*) FROM (
                    SELECT week_key, show_key, market_tg_key, COUNT(*) AS cnt
                    FROM fact_weekly_viewership
                    GROUP BY week_key, show_key, market_tg_key
                    HAVING cnt > 1
                )
                """,
            ),
            run_check(
                conn, "DQ-05", "Referential Integrity", "Gold",
                "Zero orphan show_key references in fact_weekly_viewership",
                """
                SELECT COUNT(*) FROM fact_weekly_viewership f
                LEFT JOIN dim_show s ON f.show_key = s.show_key
                WHERE s.show_key IS NULL
                """,
            ),
            run_check(
                conn, "DQ-06", "Referential Integrity", "Gold",
                "Zero orphan channel_key or market_tg_key references",
                """
                SELECT COUNT(*) FROM fact_weekly_viewership f
                LEFT JOIN dim_channel c ON f.channel_key = c.channel_key
                LEFT JOIN dim_market_tg m ON f.market_tg_key = m.market_tg_key
                WHERE c.channel_key IS NULL OR m.market_tg_key IS NULL
                """,
            ),
            run_check(
                conn, "DQ-07", "Validity & Bounds", "Gold",
                "TRP ratings within realistic BARC bounds (0 < TRP <= 15.0)",
                "SELECT COUNT(*) FROM fact_weekly_viewership WHERE trp_rating <= 0 OR trp_rating > 15.0",
            ),
            run_check(
                conn, "DQ-08", "Validity & Bounds", "Gold",
                "Channel share percentages within [0, 100] and positive TSV",
                """
                SELECT COUNT(*) FROM fact_weekly_viewership
                WHERE channel_share_pct < 0 OR channel_share_pct > 100 OR tsv_minutes <= 0
                """,
            ),
            run_check(
                conn, "DQ-09", "Standardization", "Silver",
                "All channel & show names trimmed of leading/trailing whitespace",
                """
                SELECT COUNT(*) FROM (
                    SELECT channel_name FROM silver_channels WHERE channel_name <> TRIM(channel_name)
                    UNION ALL
                    SELECT show_name FROM silver_shows WHERE show_name <> TRIM(show_name)
                )
                """,
            ),
            run_check(
                conn, "DQ-10", "Standardization", "Silver",
                "Channel distribution_type standardized strictly to ('Pay', 'FTA')",
                "SELECT COUNT(*) FROM silver_channels WHERE distribution_type NOT IN ('Pay', 'FTA')",
            ),
            run_check(
                conn, "DQ-11", "Imputation", "Silver",
                "Missing raw TSV values imputed cleanly in Silver",
                "SELECT COUNT(*) FROM silver_weekly_ratings WHERE is_tsv_imputed = 1 AND tsv_minutes > 0",
                expect_zero_violations=False, min_expected=1,
            ),
            run_check(
                conn, "DQ-12", "Quarantine", "Silver",
                "Corrupted/orphan raw rows isolated in silver_quarantine_ratings",
                "SELECT COUNT(*) FROM silver_quarantine_ratings",
                expect_zero_violations=False, min_expected=1,
            ),
            run_check(
                conn, "DQ-13", "Reconciliation", "Silver -> Gold",
                "Silver cleansed row count reconciles 1:1 with Gold fact row count",
                """
                SELECT ABS(
                    (SELECT COUNT(*) FROM silver_weekly_ratings) -
                    (SELECT COUNT(*) FROM fact_weekly_viewership)
                )
                """,
            ),
            run_check(
                conn, "DQ-14", "Analytical Marts", "Gold",
                "All 6 analytical marts return populated results",
                """
                SELECT CASE WHEN
                    (SELECT COUNT(*) FROM mart_top_shows_leaderboard) > 0 AND
                    (SELECT COUNT(*) FROM mart_show_52w_summary) > 0 AND
                    (SELECT COUNT(*) FROM mart_channel_dominance) > 0 AND
                    (SELECT COUNT(*) FROM mart_timeslot_heatmap) > 0 AND
                    (SELECT COUNT(*) FROM mart_market_demographic_profile) > 0 AND
                    (SELECT COUNT(*) FROM mart_broadcaster_roi) > 0
                THEN 0 ELSE 1 END
                """,
            ),
        ]

        # Collect lineage & quarantine breakdown stats
        layer_counts = {}
        for tbl in [
            "bronze_weekly_ratings",
            "silver_weekly_ratings",
            "silver_quarantine_ratings",
            "fact_weekly_viewership",
            "dim_show",
            "dim_channel",
            "dim_broadcaster",
            "dim_date",
            "dim_market_tg",
        ]:
            layer_counts[tbl] = conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]

        quarantine_rows = [
            {
                "barc_week": r[0],
                "show_code": r[1],
                "trp_rating": r[2],
                "quarantine_reason": r[3],
            }
            for r in conn.execute(
                "SELECT barc_week, show_code, trp_rating, quarantine_reason FROM silver_quarantine_ratings"
            ).fetchall()
        ]

        imputed_count = conn.execute(
            "SELECT COUNT(*) FROM silver_weekly_ratings WHERE is_tsv_imputed = 1"
        ).fetchone()[0]
        deduped_count = (
            layer_counts["bronze_weekly_ratings"]
            - layer_counts["silver_weekly_ratings"]
            - layer_counts["silver_quarantine_ratings"]
        )

        passed_count = sum(1 for c in checks if c["status"] == "PASS")
        report = {
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "overall_status": "PASS" if passed_count == len(checks) else "FAIL",
            "score_pct": round((passed_count / len(checks)) * 100.0, 1),
            "passed_checks": passed_count,
            "total_checks": len(checks),
            "remediation_summary": {
                "duplicates_removed": deduped_count,
                "missing_tsv_imputed": imputed_count,
                "anomalies_quarantined": len(quarantine_rows),
            },
            "layer_counts": layer_counts,
            "quarantined_records": quarantine_rows,
            "checks": checks,
        }

        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        return report
    finally:
        conn.close()


if __name__ == "__main__":
    rep = run_dq_audit()
    print(f"DQ Audit Status: {rep['overall_status']} ({rep['passed_checks']}/{rep['total_checks']} passed, {rep['score_pct']}%)")
    for chk in rep["checks"]:
        print(f"  [{chk['status']}] {chk['check_id']} ({chk['category']}): {chk['description']} -> {chk['detail']}")
