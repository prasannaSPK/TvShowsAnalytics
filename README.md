


<img width="1680" height="1050" alt="Screenshot 2026-12-15 at 11 03 20 PM" src="https://github.com/user-attachments/assets/fe51ef2a-0f58-42a0-8b7a-d8ab9382fb77" />


<img width="1680" height="1050" alt="Screenshot 2026-12-15 at 11 03 28 PM" src="https://github.com/user-attachments/assets/775e7b37-97d8-45c7-b311-65643cff0974" />



# 📺 Indian Television Viewership & TRP Analytics Platform

An end-to-end **Data Engineering & Business Intelligence** project analyzing the top most-watched shows on Indian Television — complete with a **Medallion Architecture (Bronze → Silver → Gold)** SQLite data warehouse, **Kimball Star Schema** data model, automated **Data Quality (DQ)** validation framework, **REST API + Live SQL Playground**, and an interactive **Broadcast Analytics Dashboard**.

> **Note on Data Provenance:** All viewership numbers, TRP ratings, AMA impressions, and ad-rate estimates in this project are **deterministically simulated** (seed-controlled synthetic dataset spanning 52 BARC-style broadcast weeks) modeled faithfully on real Indian television industry structures, prime-time dynamics, Pay vs. Free-to-Air (FTA) distribution, and flagship shows across Hindi GEC, Comedy, Reality, Mythological, and Sports.

---

## 🏗️ Architecture Overview

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  1. RAW / SOURCE LAYER (pipeline/generate_raw_data.py → data/raw/)           │
│     • raw_shows_master.csv   • raw_channels_master.csv                       │
│     • raw_ad_rates.csv       • raw_weekly_ratings.csv (with realistic noise) │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│  2. MEDALLION DATA WAREHOUSE (SQLite + sql/ + pipeline/run_elt.py)           │
│                                                                              │
│  [BRONZE] Raw landing tables + ingestion metadata (_ingested_at, _row_hash)  │
│     ├── bronze_shows_master, bronze_channels_master                          │
│     └── bronze_weekly_ratings, bronze_ad_rates                               │
│                                                                              │
│  [SILVER] Deduplicated, standardized, null-handled & anomaly-tagged          │
│     ├── silver_shows, silver_channels                                        │
│     └── silver_weekly_ratings (validated grain & cleansed strings)           │
│                                                                              │
│  [GOLD - STAR SCHEMA] Kimball Dimensional Model (data/processed/tv_dw.db)    │
│     ├── Dims : dim_date, dim_broadcaster, dim_channel, dim_show, dim_market  │
│     ├── Fact : fact_weekly_viewership (TRP, AMA '000s, Reach, TSV, Share, ₹)  │
│     └── Marts: mart_top_shows_leaderboard, mart_channel_dominance,           │
│                mart_timeslot_heatmap, mart_market_demographic_profile,       │
│                mart_broadcaster_roi                                          │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│  3. DATA QUALITY & TESTING (pipeline/data_quality.py & tests/)               │
│     • Schema, completeness, uniqueness, FK integrity, range & reconciliation │
│     • Outputs data/processed/dq_report.json                                  │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│  4. ANALYTICAL API & BI DASHBOARD (server/app.py & dashboard/)               │
│     • Live SQLite-backed REST API + Static JSON snapshot fallback            │
│     • 5-Tab Interactive Dashboard: Executive Overview, Show Deep-Dive,         │
│       Prime-Time War Room, Market & Demographics, Lineage + SQL Playground   │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 🚀 Quickstart

Zero external dependencies required — runs cleanly with **Python 3.9+** standard library (`sqlite3`, `http.server`, `unittest`) and modern browsers.

```bash
# 1. Run full ELT pipeline (Generate Raw -> Bronze -> Silver -> Gold -> DQ -> Static Export)
make pipeline

# 2. Run automated data quality & unit tests
make test

# 3. Start the live analytics API & dashboard server (http://localhost:8050)
make serve
```

Or run the all-in-one command:

```bash
python3 pipeline/run_all.py && python3 server/app.py --port 8050
```

Then open **http://localhost:8050** in your browser.

---

## 📊 Key Analytical Capabilities

1. **Top Shows Leaderboard & Momentum**: Weekly TRP (TVR %), AMA ('000s Impressions), 4-week rolling average, Week-over-Week delta, Rank Movement (`▲`/`▼`), Peak TRP, and Consistency Score.
2. **Prime-Time Battleground (6:30 PM – 11:00 PM)**: Slot-by-slot heatmap showing where Star Plus, Colors, Sony SAB, Zee TV, and Dangal TV win or lose audience share.
3. **Market & Demographic Intelligence**: HSM Urban vs. HSM Rural skew index, Pay TV vs. DD Free Dish (FTA) dynamics, NCCS A/B/C and Age-Gender affinity profiles.
4. **Broadcaster ROI & Event Impact**: Quantifies TRP lift during IPL season, Grand Finales, and Festive Mahasangam crossovers alongside estimated ad revenue (`₹ Cr`).
5. **Data Governance & Live SQL**: Built-in Star Schema explorer, Data Quality audit scorecard, and an interactive read-only **SQL Playground** querying `tv_dw.db` directly.

---

## 📁 Project Structure

```
indian-tv-trp-analytics/
├── Makefile                        # One-command build, test, and serve targets
├── README.md                       # Project overview and quickstart
├── docs/
│   ├── data_model.md               # Kimball Star Schema ERD, grains, SCD strategy
│   └── metrics_glossary.md         # Industry formulas (TRP, AMA, TSV, GRP, HHI)
├── data/
│   ├── raw/                        # Generated raw CSV files (Bronze source)
│   └── processed/                  # SQLite DW (tv_dw.db) & dq_report.json
├── sql/
│   ├── bronze/01_create_bronze.sql # Bronze DDL
│   ├── silver/02_transform_silver.sql # Cleansing, dedupe & standardization SQL
│   └── gold/
│       ├── 03_star_schema.sql      # Dimensions & Fact tables + indexes
│       └── 04_analytical_marts.sql # Pre-aggregated BI marts & views
├── pipeline/
│   ├── generate_raw_data.py        # Deterministic 52-week simulator + dirty cases
│   ├── run_elt.py                  # Bronze -> Silver -> Gold SQLite orchestrator
│   ├── data_quality.py             # Automated DQ audit suite
│   ├── export_static.py            # Exports dashboard JSON snapshots
│   └── run_all.py                  # End-to-end pipeline runner
├── server/
│   └── app.py                      # Pure-Python REST API + SQL query endpoint + static server
├── dashboard/
│   ├── index.html                  # Multi-tab Broadcast Analytics UI
│   ├── assets/
│   │   ├── styles.css              # Design tokens, dark/light themes, responsive grid
│   │   ├── charts.js               # Custom SVG/Canvas interactive charts & tooltips
│   │   └── app.js                  # State management, API client, SQL playground
│   └── data/                       # Pre-exported static JSON snapshots
└── tests/
    └── test_pipeline.py            # End-to-end pipeline, SQL & DQ unit tests
```
