# 📐 Data Model & Medallion Architecture

## 1. Medallion Layer Strategy

| Layer | Prefix | Purpose | Key Transformations |
| :--- | :--- | :--- | :--- |
| **Bronze** | `bronze_*` | Immutable raw landing zone | Preserves source CSV strings, adds `_ingested_at`, `_source_file`, `_row_hash` |
| **Silver** | `silver_*` | Conformed & cleansed entities | Deduplicates composite keys, trims/standardizes casing, casts numeric types, imputes missing non-critical metrics, flags out-of-range anomalies |
| **Gold (Core)** | `dim_*`, `fact_*` | Kimball Star Schema | Surrogate keys, conformed dimensions, indexed fact grain (`week_key × show_key × market_tg_key`) |
| **Gold (Marts)** | `mart_*` | BI-ready analytical views | Window functions (`LAG`, `AVG OVER 4 ROWS`, `RANK`), rolling momentum, HHI market concentration, ROI indices |

---

## 2. Kimball Star Schema (ERD)

```mermaid
erDiagram
    dim_date ||--o{ fact_weekly_viewership : "week_key"
    dim_show ||--o{ fact_weekly_viewership : "show_key"
    dim_channel ||--o{ fact_weekly_viewership : "channel_key"
    dim_broadcaster ||--o{ dim_channel : "broadcaster_key"
    dim_market_tg ||--o{ fact_weekly_viewership : "market_tg_key"

    dim_date {
        int week_key PK
        text barc_week "e.g. 2026-W01"
        int year
        int week_num
        int quarter
        text month_name
        text week_start_date
        int is_festive_week
        int is_ipl_season
    }

    dim_broadcaster {
        int broadcaster_key PK
        text broadcaster_code UK
        text broadcaster_name
        text parent_group
        text hq_city
    }

    dim_channel {
        int channel_key PK
        text channel_code UK
        text channel_name
        int broadcaster_key FK
        text language
        text distribution_type "Pay | FTA"
        text primary_genre
        real base_10sec_rate_inr
    }

    dim_show {
        int show_key PK
        text show_code UK
        text show_name
        int channel_key FK
        text genre
        text sub_genre
        text air_time_slot "e.g. 22:00"
        text slot_band "Early Prime | Prime | Late Prime | Weekend"
        text production_house
        int launch_year
        int is_weekend_only
        text status "Running | Seasonal | Event"
    }

    dim_market_tg {
        int market_tg_key PK
        text market_tg_code UK
        text market_name "HSM U+R | HSM Urban | HSM Rural | All India"
        text tg_label "2+ | F 15+ ABC | M 15-44 | Kids/All"
        text urban_rural_scope
        int universe_000s
    }

    fact_weekly_viewership {
        int viewership_id PK
        int week_key FK
        int show_key FK
        int channel_key FK
        int market_tg_key FK
        real trp_rating
        real ama_000s
        real reach_000s
        real tsv_minutes
        real channel_share_pct
        real est_ad_revenue_cr
        int trp_rank_overall
        int trp_rank_genre
        int is_special_event
        text event_tag
    }
```

---

## 3. Fact Grain & SCD Strategy

- **Fact Grain:** One row per **`(week_key, show_key, market_tg_key)`** — representing the weekly BARC-style viewership performance of a show within a specific market and target group (TG).
- **Additive vs. Non-Additive Measures:**
  - *Additive:* `ama_000s` (across non-overlapping markets), `est_ad_revenue_cr`
  - *Semi-Additive / Non-Additive:* `trp_rating` (weighted by `universe_000s`), `reach_000s`, `tsv_minutes`, `channel_share_pct` — never blindly summed across weeks or markets; aggregated via `AVG` or universe-weighted ratios.
- **SCD Design Note:** Show metadata (`dim_show`) supports slot/channel transitions via effective-dated attributes in production; in this warehouse, `silver_shows` resolves canonical show IDs and current slot assignments while preserving `is_special_event` flags at the fact grain.
