"""
Medallion ELT Orchestrator (Bronze -> Silver -> Gold Star Schema & Marts).

Loads raw CSV files into SQLite Bronze tables with lineage metadata, then
executes declarative SQL transforms for Silver cleansing/quarantine and
Gold Kimball Star Schema + analytical marts.
"""

from __future__ import annotations

import csv
import datetime as dt
import hashlib
import sqlite3
from pathlib import Path
from typing import Dict

BASE_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = BASE_DIR / "data" / "raw"
DB_PATH = BASE_DIR / "data" / "processed" / "tv_dw.db"
SQL_DIR = BASE_DIR / "sql"

BRONZE_CSV_MAP: Dict[str, str] = {
    "bronze_broadcasters_master": "raw_broadcasters_master.csv",
    "bronze_channels_master": "raw_channels_master.csv",
    "bronze_shows_master": "raw_shows_master.csv",
    "bronze_markets_master": "raw_markets_master.csv",
    "bronze_weeks_calendar": "raw_weeks_calendar.csv",
    "bronze_weekly_ratings": "raw_weekly_ratings.csv",
}


def compute_row_hash(row: list[str]) -> str:
    payload = "|".join(row).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:16]


def load_bronze_tables(conn: sqlite3.Connection, ingested_at: str) -> Dict[str, int]:
    counts: Dict[str, int] = {}
    for table_name, filename in BRONZE_CSV_MAP.items():
        csv_path = RAW_DIR / filename
        if not csv_path.exists():
            raise FileNotFoundError(f"Missing raw file: {csv_path}")

        with open(csv_path, "r", encoding="utf-8", newline="") as f:
            reader = csv.reader(f)
            headers = next(reader)
            rows_to_insert = []
            for row in reader:
                row_hash = compute_row_hash(row)
                rows_to_insert.append(row + [ingested_at, filename, row_hash])

        placeholders = ", ".join(["?"] * (len(headers) + 3))
        col_list = ", ".join(headers + ["_ingested_at", "_source_file", "_row_hash"])
        conn.executemany(
            f"INSERT INTO {table_name} ({col_list}) VALUES ({placeholders})",
            rows_to_insert,
        )
        counts[table_name] = len(rows_to_insert)
    return counts


def run_sql_file(conn: sqlite3.Connection, path: Path) -> None:
    sql_text = path.read_text(encoding="utf-8")
    conn.executescript(sql_text)


def run_elt(db_path: Path = DB_PATH) -> Dict[str, int]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if db_path.exists():
        db_path.unlink()

    ingested_at = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

    conn = sqlite3.connect(str(db_path))
    try:
        # 1. Bronze DDL + Load
        run_sql_file(conn, SQL_DIR / "bronze" / "01_create_bronze.sql")
        bronze_counts = load_bronze_tables(conn, ingested_at)
        conn.commit()

        # 2. Silver Cleansing & Quarantine
        run_sql_file(conn, SQL_DIR / "silver" / "02_transform_silver.sql")

        # 3. Gold Star Schema
        run_sql_file(conn, SQL_DIR / "gold" / "03_star_schema.sql")

        # 4. Gold Analytical Marts
        run_sql_file(conn, SQL_DIR / "gold" / "04_analytical_marts.sql")

        conn.commit()

        # Gather summary row counts
        summary = dict(bronze_counts)
        for tbl in [
            "silver_broadcasters",
            "silver_channels",
            "silver_shows",
            "silver_markets",
            "silver_weeks",
            "silver_weekly_ratings",
            "silver_quarantine_ratings",
            "dim_date",
            "dim_broadcaster",
            "dim_channel",
            "dim_show",
            "dim_market_tg",
            "fact_weekly_viewership",
        ]:
            summary[tbl] = conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
        return summary
    finally:
        conn.close()


if __name__ == "__main__":
    counts = run_elt()
    print("ELT Pipeline completed successfully:")
    for k, v in counts.items():
        print(f"  - {k}: {v:,} rows")
