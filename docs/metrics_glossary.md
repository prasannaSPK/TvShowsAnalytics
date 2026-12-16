# 📖 Indian TV Viewership Metrics Glossary

| Metric | Symbol / Column | Definition & Formula |
| :--- | :--- | :--- |
| **TRP / TVR (%)** | `trp_rating` | **Television Rating Point (Target Rating Point):** Percentage of the target universe (`universe_000s`) tuned in to an average minute of the show.<br>`TRP = (AMA_000s / Universe_000s) × 100` |
| **AMA ('000s)** | `ama_000s` | **Average Minute Audience (in Thousands):** Average number of individuals in the target group watching the show per minute across its telecast duration. |
| **Reach ('000s)** | `reach_000s` | **Cumulative Reach:** Unique individuals who watched at least 1 consecutive minute of the program during the broadcast week. |
| **TSV (mins)** | `tsv_minutes` | **Time Spent per Viewer:** Average minutes spent per reached viewer.<br>`TSV = (AMA_000s × Show_Duration_Mins) / Reach_000s` |
| **Channel Share (%)** | `channel_share_pct` | Share of total genre/slot TV viewing captured by the show's channel during its telecast slot. |
| **WoW Change** | `trp_wow_delta` | Week-over-Week change in TRP (`TRP_t - TRP_{t-1}`) and rank delta (`Prev_Rank - Curr_Rank`). |
| **4W Rolling Avg** | `trp_4w_ma` | 4-week trailing moving average (`AVG(trp_rating) OVER (ROWS BETWEEN 3 PRECEDING AND CURRENT ROW)`) to smooth one-off spikes. |
| **Consistency Index** | `consistency_score` | Measures rating stability over 52 weeks: `100 × (1 - STDDEV(trp) / AVG(trp))`, clamped `[0, 100]`. |
| **HHI Concentration** | `hhi_index` | **Herfindahl-Hirschman Index** on broadcaster GRP shares (`Σ share_i²`). Values > 2,500 indicate a highly concentrated broadcast market. |
| **Urban Skew Index** | `urban_skew_index` | Ratio of HSM Urban TRP to HSM Rural TRP (`TRP_Urban / TRP_Rural`). `> 1.15` = Urban-skewing; `< 0.85` = Rural/FTA-skewing. |
| **Est. Ad Revenue** | `est_ad_revenue_cr` | Estimated weekly ad revenue in **₹ Crores** derived from channel 10-sec spot rate, weekly ad inventory seconds, and TRP-indexed demand multiplier. |
