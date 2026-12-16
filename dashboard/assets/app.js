import {
  PALETTE,
  hideTooltip,
  renderDonutChart,
  renderHorizontalBars,
  renderMultiLineChart,
  renderScatterPlot,
  renderSparkline,
  showTooltip,
} from "./charts.js";

const state = {
  apiAvailable: true,
  snapshot: null,
  filters: null,
  market: "HSM_UR_2PLUS",
  week: "",
  genre: "ALL",
  channel: "ALL",
  activeTab: "overview",
  selectedCompareShows: ["SH_ANUPAMAA", "SH_YRKKH", "SH_UDNE", "SH_TMKOC"],
  compareMetric: "trp_rating",
  summaryRows: [],
  summarySort: { key: "avg_trp", dir: "desc" },
  overviewData: null,
  governanceData: null,
};

async function apiGet(path) {
  try {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    state.apiAvailable = false;
    document.getElementById("data-mode-badge").textContent = "Static Snapshot Mode";
    if (!state.snapshot) {
      const snapRes = await fetch("data/snapshot.json");
      state.snapshot = await snapRes.json();
    }
    return null;
  }
}

function fmtNum(n, digits = 0) {
  if (n === null || n === undefined) return "—";
  return Number(n).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* --------------------------------------------------------------------------
   Initialization & Filter Binding
   -------------------------------------------------------------------------- */
async function init() {
  const filters = (await apiGet("/api/filters")) || state.snapshot?.filters;
  state.filters = filters;
  state.week = filters.latest_week;

  populateFilters(filters);
  bindEvents();

  await refreshAllActive();
}

function populateFilters(filters) {
  const marketSel = document.getElementById("filter-market");
  marketSel.innerHTML = filters.markets
    .map(
      (m) =>
        `<option value="${m.market_tg_code}" ${m.market_tg_code === state.market ? "selected" : ""}>
          ${escapeHtml(m.market_name)} · ${escapeHtml(m.tg_label)}
        </option>`
    )
    .join("");

  const weekSel = document.getElementById("filter-week");
  weekSel.innerHTML = [...filters.weeks]
    .reverse()
    .map(
      (w) =>
        `<option value="${w.barc_week}" ${w.barc_week === state.week ? "selected" : ""}>
          ${w.barc_week} (${w.week_start_date})
        </option>`
    )
    .join("");

  const genreSel = document.getElementById("filter-genre");
  genreSel.innerHTML =
    `<option value="ALL">All Genres</option>` +
    filters.genres.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join("");

  const chSel = document.getElementById("filter-channel");
  chSel.innerHTML =
    `<option value="ALL">All Channels</option>` +
    filters.channels
      .map((c) => `<option value="${escapeHtml(c.channel_name)}">${escapeHtml(c.channel_name)} (${c.distribution_type})</option>`)
      .join("");
}

function bindEvents() {
  document.getElementById("filter-market").addEventListener("change", (e) => {
    state.market = e.target.value;
    refreshAllActive();
  });
  document.getElementById("filter-week").addEventListener("change", (e) => {
    state.week = e.target.value;
    refreshOverview();
  });
  document.getElementById("filter-genre").addEventListener("change", (e) => {
    state.genre = e.target.value;
    refreshOverview();
    if (state.activeTab === "deepdive") refreshDeepDive();
  });
  document.getElementById("filter-channel").addEventListener("change", (e) => {
    state.channel = e.target.value;
    refreshOverview();
    if (state.activeTab === "deepdive") refreshDeepDive();
  });

  document.getElementById("btn-prev-week").addEventListener("click", () => stepWeek(-1));
  document.getElementById("btn-next-week").addEventListener("click", () => stepWeek(1));

  document.getElementById("btn-theme-toggle").addEventListener("click", () => {
    const html = document.documentElement;
    const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
    html.setAttribute("data-theme", next);
    document.getElementById("btn-theme-toggle").textContent = next === "dark" ? "☀ Light" : "🌙 Dark";
  });

  document.getElementById("btn-export-csv").addEventListener("click", exportLeaderboardCsv);

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("#compare-metric-toggle .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#compare-metric-toggle .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.compareMetric = btn.dataset.metric;
      refreshCompareOnly();
    });
  });

  document.querySelectorAll("#summary-table th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (state.summarySort.key === key) {
        state.summarySort.dir = state.summarySort.dir === "desc" ? "asc" : "desc";
      } else {
        state.summarySort = { key, dir: "desc" };
      }
      renderSummaryTable();
    });
  });

  document.getElementById("btn-run-sql").addEventListener("click", runSqlPlayground);
  document.getElementById("sql-input").addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      runSqlPlayground();
    }
  });
}

function stepWeek(delta) {
  const weeks = state.filters.weeks;
  const idx = weeks.findIndex((w) => w.barc_week === state.week);
  const nextIdx = Math.max(0, Math.min(weeks.length - 1, idx + delta));
  state.week = weeks[nextIdx].barc_week;
  document.getElementById("filter-week").value = state.week;
  refreshOverview();
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll(".tab-btn").forEach((b) => {
    const active = b.dataset.tab === tabId;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === `tab-${tabId}`);
  });

  if (tabId === "overview") refreshOverview();
  else if (tabId === "deepdive") refreshDeepDive();
  else if (tabId === "primetime") refreshPrimetime();
  else if (tabId === "demographics") refreshDemographics();
  else if (tabId === "governance") refreshGovernance();
}

async function refreshAllActive() {
  renderWeekContext();
  await refreshOverview();
  if (state.activeTab === "deepdive") await refreshDeepDive();
  if (state.activeTab === "primetime") await refreshPrimetime();
  if (state.activeTab === "demographics") await refreshDemographics();
  if (state.activeTab === "governance") await refreshGovernance();
}

function renderWeekContext() {
  const wk = state.filters.weeks.find((w) => w.barc_week === state.week);
  const mkt = state.filters.markets.find((m) => m.market_tg_code === state.market);
  const el = document.getElementById("week-context-pills");
  if (!wk || !mkt) return;
  const pills = [
    `<span class="pill">Universe: ${fmtNum(mkt.universe_000s / 1000, 1)}M individuals</span>`,
    `<span class="pill">Q${wk.quarter} · ${wk.month_name} ${wk.year}</span>`,
  ];
  if (wk.is_ipl_season) pills.push(`<span class="pill pill-ipl">🏏 IPL Season Window</span>`);
  if (wk.is_festive_week) pills.push(`<span class="pill pill-festive">🪔 Festive Broadcast Week</span>`);
  el.innerHTML = pills.join("");
}

/* --------------------------------------------------------------------------
   TAB 1: EXECUTIVE OVERVIEW
   -------------------------------------------------------------------------- */
async function refreshOverview() {
  renderWeekContext();
  const qs = new URLSearchParams({
    market: state.market,
    week: state.week,
    genre: state.genre,
    channel: state.channel,
  });
  const data = (await apiGet(`/api/overview?${qs.toString()}`)) || state.snapshot?.overview;
  state.overviewData = data;
  if (!data) return;

  const k = data.kpis;
  const wowSign = k.top_show_wow > 0 ? "+" : "";
  const wowCls = k.top_show_wow >= 0 ? "delta-up" : "delta-down";

  document.getElementById("overview-kpis").innerHTML = `
    <div class="kpi-card" style="--kpi-accent:#f59e0b">
      <div class="kpi-label">#1 Most Watched Show</div>
      <div class="kpi-value">${k.top_show_trp.toFixed(2)}% <span style="font-size:0.85rem;font-weight:500;color:var(--text-muted)">TRP</span></div>
      <div class="kpi-sub">
        <strong>${escapeHtml(k.top_show_name)}</strong> · ${escapeHtml(k.top_show_channel)}
        <span class="${wowCls}">${wowSign}${k.top_show_wow.toFixed(2)} WoW</span>
      </div>
    </div>
    <div class="kpi-card" style="--kpi-accent:#22d3ee">
      <div class="kpi-label">Total Tracked AMA</div>
      <div class="kpi-value">${fmtNum(k.total_ama_millions, 1)}M</div>
      <div class="kpi-sub">${k.tracked_shows_count} active shows · ${k.total_grp} total GRP</div>
    </div>
    <div class="kpi-card" style="--kpi-accent:#10b981">
      <div class="kpi-label">Channel Leader</div>
      <div class="kpi-value">${escapeHtml(k.leading_channel)}</div>
      <div class="kpi-sub">${k.leading_channel_share}% of tracked GRPs · HHI ${fmtNum(k.hhi_index)}</div>
    </div>
    <div class="kpi-card" style="--kpi-accent:#a78bfa">
      <div class="kpi-label">Avg Time Spent (TSV)</div>
      <div class="kpi-value">${k.avg_tsv_minutes} <span style="font-size:0.85rem;font-weight:500;color:var(--text-muted)">mins</span></div>
      <div class="kpi-sub">Weekly viewer engagement depth</div>
    </div>
    <div class="kpi-card" style="--kpi-accent:#f43f5e">
      <div class="kpi-label">Est. Weekly Ad Spend</div>
      <div class="kpi-value">₹${fmtNum(k.weekly_ad_rev_cr, 1)} Cr</div>
      <div class="kpi-sub">Modeled from spot rates & TRP demand</div>
    </div>
  `;

  document.getElementById("leaderboard-count-pill").textContent = `${data.leaderboard.length} shows`;
  document.getElementById("hhi-pill").textContent = `HHI: ${fmtNum(k.hhi_index)}`;

  const maxTrp = Math.max(...data.leaderboard.map((r) => r.trp_rating), 1);
  const tbody = document.querySelector("#leaderboard-table tbody");
  tbody.innerHTML = data.leaderboard
    .map((r, idx) => {
      const rankNum = idx + 1;
      const rankCls = rankNum <= 3 ? `rank-${rankNum}` : "";
      const rc = r.rank_change;
      const rankDelta =
        rc > 0
          ? `<span class="delta-up">▲${rc}</span>`
          : rc < 0
          ? `<span class="delta-down">▼${Math.abs(rc)}</span>`
          : `<span class="delta-flat">•</span>`;

      const wowClsRow = r.trp_wow_delta > 0 ? "delta-up" : r.trp_wow_delta < 0 ? "delta-down" : "delta-flat";
      const wowStr = `${r.trp_wow_delta > 0 ? "+" : ""}${r.trp_wow_delta.toFixed(2)}`;
      const barPct = Math.round((r.trp_rating / maxTrp) * 100);
      const distCls = r.distribution_type === "FTA" ? "dist-fta" : "dist-pay";
      const evChip = r.event_tag ? `<span class="event-chip">${escapeHtml(r.event_tag)}</span>` : "";

      return `
        <tr class="clickable" data-show-code="${escapeHtml(r.show_code)}">
          <td>
            <div class="rank-cell">
              <span class="rank-num ${rankCls}">${rankNum}</span>
              ${rankDelta}
            </div>
          </td>
          <td>
            <div class="show-name-cell">${escapeHtml(r.show_name)}${evChip}</div>
            <div class="show-meta-sub">${escapeHtml(r.air_time_slot)} · ${escapeHtml(r.slot_band)}</div>
          </td>
          <td>${escapeHtml(r.channel_name)}<span class="dist-tag ${distCls}">${r.distribution_type}</span></td>
          <td>${escapeHtml(r.genre)}</td>
          <td class="num">
            <div class="trp-bar-wrap">
              <div class="trp-bar-track"><div class="trp-bar-fill" style="width:${barPct}%"></div></div>
              <strong>${r.trp_rating.toFixed(2)}</strong>
            </div>
          </td>
          <td class="num">${r.trp_4w_ma.toFixed(2)}</td>
          <td class="num ${wowClsRow}">${wowStr}</td>
          <td class="num">${fmtNum(r.ama_000s, 0)}</td>
          <td class="num">${r.tsv_minutes.toFixed(1)}</td>
          <td>${renderSparkline(r.sparkline, "auto")}</td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll("tr.clickable").forEach((tr) => {
    tr.addEventListener("click", () => {
      const code = tr.dataset.showCode;
      if (!state.selectedCompareShows.includes(code)) {
        state.selectedCompareShows = [code, ...state.selectedCompareShows].slice(0, 4);
      }
      switchTab("deepdive");
    });
  });

  renderDonutChart(
    document.getElementById("channel-donut-chart"),
    data.channel_share,
    document.getElementById("channel-share-legend")
  );

  renderHorizontalBars(
    document.getElementById("genre-bars-chart"),
    data.genre_share,
    "genre",
    "total_grp",
    " GRP"
  );

  const payItem = data.distribution_split.find((d) => d.distribution_type === "Pay") || { total_grp: 0, show_count: 0, avg_tsv: 0 };
  const ftaItem = data.distribution_split.find((d) => d.distribution_type === "FTA") || { total_grp: 0, show_count: 0, avg_tsv: 0 };
  document.getElementById("pay-fta-strip").innerHTML = `
    <div class="split-box">
      <div class="lbl">Pay TV Networks</div>
      <div class="val" style="color:var(--cyan)">${payItem.total_grp} GRP</div>
      <div class="sub">${payItem.show_count} shows · ${payItem.avg_tsv}m TSV</div>
    </div>
    <div class="split-box">
      <div class="lbl">Free-to-Air (FTA)</div>
      <div class="val" style="color:var(--emerald)">${ftaItem.total_grp} GRP</div>
      <div class="sub">${ftaItem.show_count} shows · ${ftaItem.avg_tsv}m TSV</div>
    </div>
  `;

  renderMultiLineChart(document.getElementById("overview-trend-chart"), data.trend_series, {
    yField: "trp_rating",
    legendEl: document.getElementById("trend-legend"),
    selectedWeek: state.week,
  });
}

/* --------------------------------------------------------------------------
   TAB 2: SHOW DEEP-DIVE & COMPARE
   -------------------------------------------------------------------------- */
async function refreshDeepDive() {
  renderShowPickerPills();
  const qs = new URLSearchParams({
    market: state.market,
    genre: state.genre,
    channel: state.channel,
  });
  const summaryRows = (await apiGet(`/api/shows/summary?${qs.toString()}`)) || state.snapshot?.shows_summary || [];
  state.summaryRows = summaryRows;
  renderSummaryTable();
  await refreshCompareOnly();
}

function renderShowPickerPills() {
  const el = document.getElementById("show-picker-pills");
  el.innerHTML = state.filters.shows
    .map((s) => {
      const selected = state.selectedCompareShows.includes(s.show_code);
      return `<button class="show-pill ${selected ? "selected" : ""}" data-code="${escapeHtml(s.show_code)}">
        ${escapeHtml(s.show_name)} <span style="opacity:0.65">(${escapeHtml(s.channel_name)})</span>
      </button>`;
    })
    .join("");

  el.querySelectorAll(".show-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.dataset.code;
      if (state.selectedCompareShows.includes(code)) {
        if (state.selectedCompareShows.length > 1) {
          state.selectedCompareShows = state.selectedCompareShows.filter((c) => c !== code);
        }
      } else {
        if (state.selectedCompareShows.length >= 4) {
          state.selectedCompareShows.shift();
        }
        state.selectedCompareShows.push(code);
      }
      renderShowPickerPills();
      refreshCompareOnly();
    });
  });
}

async function refreshCompareOnly() {
  const qs = new URLSearchParams({
    market: state.market,
    shows: state.selectedCompareShows.join(","),
  });
  const cmp = (await apiGet(`/api/shows/compare?${qs.toString()}`)) || state.snapshot?.compare_default;
  if (!cmp) return;

  const cardsEl = document.getElementById("compare-summary-cards");
  cardsEl.innerHTML = cmp.summaries
    .map((s, idx) => {
      const color = PALETTE[idx % PALETTE.length];
      return `
        <div class="compare-card" style="border-top:3px solid ${color}">
          <h3>${escapeHtml(s.show_name)}</h3>
          <div class="meta">${escapeHtml(s.channel_name)} · ${escapeHtml(s.genre)} · ${escapeHtml(s.air_time_slot)}</div>
          <div class="compare-metrics">
            <div><span>52W Avg TRP</span><strong>${s.avg_trp}%</strong></div>
            <div><span>Peak TRP</span><strong>${s.peak_trp}%</strong></div>
            <div><span>Consistency</span><strong>${s.consistency_score}/100</strong></div>
            <div><span>Best Rank</span><strong>#${s.best_rank}</strong></div>
            <div><span>Avg AMA</span><strong>${fmtNum(s.avg_ama_000s, 0)}k</strong></div>
            <div><span>Est. Ad Rev</span><strong>₹${fmtNum(s.total_ad_revenue_cr, 1)} Cr</strong></div>
          </div>
        </div>
      `;
    })
    .join("");

  renderMultiLineChart(document.getElementById("compare-trend-chart"), cmp.series, {
    yField: state.compareMetric,
    invertY: state.compareMetric === "trp_rank_overall",
  });
}

function renderSummaryTable() {
  const { key, dir } = state.summarySort;
  const rows = [...state.summaryRows].sort((a, b) => {
    const va = a[key];
    const vb = b[key];
    if (typeof va === "number" && typeof vb === "number") {
      return dir === "asc" ? va - vb : vb - va;
    }
    return dir === "asc"
      ? String(va).localeCompare(String(vb))
      : String(vb).localeCompare(String(va));
  });

  const tbody = document.querySelector("#summary-table tbody");
  tbody.innerHTML = rows
    .map(
      (r) => `
      <tr>
        <td><strong>${escapeHtml(r.show_name)}</strong></td>
        <td>${escapeHtml(r.channel_name)}</td>
        <td>${escapeHtml(r.genre)}</td>
        <td>${escapeHtml(r.air_time_slot)}</td>
        <td class="num">${r.weeks_aired}</td>
        <td class="num"><strong>${r.avg_trp.toFixed(2)}%</strong></td>
        <td class="num">${r.peak_trp.toFixed(2)}%</td>
        <td class="num">${fmtNum(r.avg_ama_000s, 0)}</td>
        <td class="num">${r.avg_tsv_mins.toFixed(1)}m</td>
        <td class="num">${r.consistency_score}</td>
        <td class="num">#${r.best_rank}</td>
        <td class="num">₹${fmtNum(r.total_ad_revenue_cr, 1)}</td>
      </tr>
    `
    )
    .join("");
}

/* --------------------------------------------------------------------------
   TAB 3: PRIME-TIME WAR ROOM
   -------------------------------------------------------------------------- */
async function refreshPrimetime() {
  const data = (await apiGet(`/api/timeslots?market=${encodeURIComponent(state.market)}`)) || state.snapshot?.timeslots;
  if (!data) return;

  document.getElementById("slot-band-cards").innerHTML = data.slot_bands
    .map(
      (b, idx) => `
      <div class="kpi-card" style="--kpi-accent:${PALETTE[idx % PALETTE.length]}">
        <div class="kpi-label">${escapeHtml(b.slot_band)}</div>
        <div class="kpi-value">${b.avg_trp.toFixed(2)}% <span style="font-size:0.82rem;color:var(--text-muted)">Avg TRP</span></div>
        <div class="kpi-sub">${b.show_count} shows · Peak ${b.peak_trp.toFixed(2)}% · ${fmtNum(b.avg_ama_000s, 0)}k AMA</div>
      </div>
    `
    )
    .join("");

  // Build Slot x Channel Heatmap Matrix
  const slots = [...new Set(data.heatmap.map((h) => h.air_time_slot))].sort();
  const channels = [...new Set(data.heatmap.map((h) => h.channel_name))];
  const maxTrp = Math.max(...data.heatmap.map((h) => h.avg_trp), 1);

  const cellMap = new Map();
  data.heatmap.forEach((h) => {
    const k = `${h.air_time_slot}__${h.channel_name}`;
    const prev = cellMap.get(k);
    if (!prev || h.avg_trp > prev.avg_trp) cellMap.set(k, h);
  });

  const headHtml = `<tr><th class="slot-col">Time Slot</th>${channels.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr>`;
  const bodyHtml = slots
    .map((slot) => {
      const tds = channels
        .map((ch) => {
          const item = cellMap.get(`${slot}__${ch}`);
          if (!item) return `<td><div class="heat-cell heat-empty">—</div></td>`;
          const intensity = Math.min(1, item.avg_trp / maxTrp);
          const bg = `rgba(34, 211, 238, ${(0.08 + intensity * 0.34).toFixed(2)})`;
          const border = intensity > 0.7 ? "rgba(245, 158, 11, 0.7)" : "var(--border)";
          return `
            <td>
              <div class="heat-cell" style="background:${bg};border-color:${border}"
                   data-tip="${escapeHtml(`${slot} · ${ch} | ${item.genre} | Avg TRP ${item.avg_trp}% | Peak ${item.peak_trp}% | Avg AMA ${fmtNum(item.avg_ama_000s, 0)}k`)}">
                <div class="trp">${item.avg_trp.toFixed(2)}%</div>
                <div class="show">${escapeHtml(item.genre)}</div>
              </div>
            </td>
          `;
        })
        .join("");
      return `<tr><th>${escapeHtml(slot)}</th>${tds}</tr>`;
    })
    .join("");

  const hmEl = document.getElementById("timeslot-heatmap");
  hmEl.innerHTML = `<table class="heatmap-table"><thead>${headHtml}</thead><tbody>${bodyHtml}</tbody></table>`;
  hmEl.querySelectorAll(".heat-cell[data-tip]").forEach((cell) => {
    cell.addEventListener("mousemove", (e) => showTooltip(e, cell.dataset.tip));
    cell.addEventListener("mouseleave", hideTooltip);
  });

  // Channel GRP Share Evolution Chart (top 6 channels)
  const chTotals = new Map();
  data.channel_trends.forEach((r) => {
    chTotals.set(r.channel_name, (chTotals.get(r.channel_name) || 0) + r.grp_share_pct);
  });
  const topChannels = [...chTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map((e) => e[0]);

  const seriesList = topChannels.map((chName) => ({
    show_name: chName,
    points: data.channel_trends
      .filter((r) => r.channel_name === chName)
      .map((r) => ({
        barc_week: r.barc_week,
        week_start_date: r.week_start_date,
        grp_share_pct: r.grp_share_pct,
      })),
  }));

  renderMultiLineChart(document.getElementById("channel-evolution-chart"), seriesList, {
    yField: "grp_share_pct",
    legendEl: document.getElementById("channel-evolution-legend"),
    selectedWeek: state.week,
  });
}

/* --------------------------------------------------------------------------
   TAB 4: MARKET & DEMOGRAPHICS
   -------------------------------------------------------------------------- */
async function refreshDemographics() {
  const data = (await apiGet("/api/demographics")) || state.snapshot?.demographics;
  if (!data) return;

  renderScatterPlot(document.getElementById("urban-rural-scatter"), data.urban_rural_skew);
  renderHorizontalBars(
    document.getElementById("market-universe-bars"),
    data.market_totals,
    "market_name",
    "avg_trp",
    "% Avg TRP"
  );

  document.querySelector("#broadcaster-roi-table tbody").innerHTML = data.broadcaster_roi
    .map(
      (b) => `
      <tr>
        <td><strong>${escapeHtml(b.broadcaster_name)}</strong></td>
        <td class="num">${b.channel_count}</td>
        <td class="num">${b.show_count}</td>
        <td class="num">${b.avg_trp.toFixed(2)}%</td>
        <td class="num">₹${fmtNum(b.avg_10sec_rate_inr)}</td>
        <td class="num">${b.trp_efficiency_index}</td>
        <td class="num"><strong>₹${fmtNum(b.annual_est_ad_rev_cr, 1)}</strong></td>
      </tr>
    `
    )
    .join("");

  document.querySelector("#skew-table tbody").innerHTML = data.urban_rural_skew
    .map((r) => {
      const idx = r.urban_skew_index || 1.0;
      const profile =
        idx >= 1.15
          ? `<span class="badge badge-subtle">Urban / Metro Skew</span>`
          : idx <= 0.85
          ? `<span class="badge pill-pass">Rural / FTA Heartlands</span>`
          : `<span class="badge badge-accent">Balanced HSM</span>`;
      const distCls = r.distribution_type === "FTA" ? "dist-fta" : "dist-pay";

      return `
        <tr>
          <td><strong>${escapeHtml(r.show_name)}</strong></td>
          <td>${escapeHtml(r.channel_name)}</td>
          <td><span class="dist-tag ${distCls}">${r.distribution_type}</span></td>
          <td>${escapeHtml(r.genre)}</td>
          <td class="num">${r.hsm_ur_trp.toFixed(2)}%</td>
          <td class="num">${r.hsm_urban_trp.toFixed(2)}%</td>
          <td class="num">${r.hsm_rural_trp.toFixed(2)}%</td>
          <td class="num">${r.all_india_trp.toFixed(2)}%</td>
          <td class="num"><strong>${idx.toFixed(2)}</strong></td>
          <td>${profile}</td>
        </tr>
      `;
    })
    .join("");
}

/* --------------------------------------------------------------------------
   TAB 5: DATA MODEL, LINEAGE, DQ & SQL PLAYGROUND
   -------------------------------------------------------------------------- */
async function refreshGovernance() {
  const gov = (await apiGet("/api/governance")) || state.snapshot?.governance;
  if (!gov) return;
  state.governanceData = gov;

  const dq = gov.dq_report;
  const lc = dq.layer_counts || {};
  const rem = dq.remediation_summary || {};

  document.getElementById("dq-overall-pill").textContent = `DQ: ${dq.overall_status} (${dq.passed_checks}/${dq.total_checks})`;

  document.getElementById("lineage-flow").innerHTML = `
    <div class="lineage-stage">
      <span class="stage-tag">Layer 1 · Bronze</span>
      <h3>Raw Ingestion</h3>
      <div class="count">${fmtNum(lc.bronze_weekly_ratings)}</div>
      <p>Immutable CSV loads with SHA-256 row hashes & ingestion timestamps.</p>
    </div>
    <div class="lineage-stage">
      <span class="stage-tag">Layer 2 · Silver</span>
      <h3>Cleansed & Deduped</h3>
      <div class="count">${fmtNum(lc.silver_weekly_ratings)}</div>
      <p>${rem.duplicates_removed} duplicates removed · ${rem.missing_tsv_imputed} missing TSVs imputed.</p>
    </div>
    <div class="lineage-stage">
      <span class="stage-tag">Quality Gate</span>
      <h3>Quarantine Vault</h3>
      <div class="count" style="color:var(--rose)">${fmtNum(lc.silver_quarantine_ratings)}</div>
      <p>Out-of-range TRP & orphan FK records isolated from Gold.</p>
    </div>
    <div class="lineage-stage">
      <span class="stage-tag">Layer 3 · Gold Star</span>
      <h3>Fact & Dimensions</h3>
      <div class="count" style="color:var(--emerald)">${fmtNum(lc.fact_weekly_viewership)}</div>
      <p>5 Conformed Dims (${lc.dim_show} shows, ${lc.dim_date} wks, ${lc.dim_market_tg} TGs).</p>
    </div>
    <div class="lineage-stage">
      <span class="stage-tag">Layer 4 · BI Marts</span>
      <h3>Analytical Views</h3>
      <div class="count" style="color:var(--cyan)">6 Marts</div>
      <p>Rolling 4W MAs, WoW deltas, HHI & Urban Skew views.</p>
    </div>
  `;

  document.querySelector("#dq-checks-table tbody").innerHTML = (dq.checks || [])
    .map(
      (c) => `
      <tr>
        <td><code>${c.check_id}</code></td>
        <td>${escapeHtml(c.category)}</td>
        <td>${escapeHtml(c.layer)}</td>
        <td>${escapeHtml(c.description)}</td>
        <td><span class="pill ${c.status === "PASS" ? "pill-pass" : ""}">${c.status}</span></td>
        <td style="font-size:0.74rem;color:var(--text-muted)">${escapeHtml(c.detail)}</td>
      </tr>
    `
    )
    .join("");

  document.querySelector("#quarantine-table tbody").innerHTML = (dq.quarantined_records || [])
    .map(
      (q) => `
      <tr>
        <td>${escapeHtml(q.barc_week)}</td>
        <td><code>${escapeHtml(q.show_code)}</code></td>
        <td class="num">${escapeHtml(q.trp_rating)}</td>
        <td><span class="event-chip">${escapeHtml(q.quarantine_reason)}</span></td>
      </tr>
    `
    )
    .join("");

  const catEl = document.getElementById("schema-catalog-list");
  catEl.innerHTML = gov.catalog
    .map(
      (t, idx) =>
        `<button class="catalog-chip ${idx === 8 ? "active" : ""}" data-tbl="${escapeHtml(t.table_name)}">
          ${escapeHtml(t.table_name)} (${fmtNum(t.row_count)})
        </button>`
    )
    .join("");

  const renderPreview = (tblName) => {
    const tbl = gov.catalog.find((t) => t.table_name === tblName);
    if (!tbl) return;
    document.getElementById("schema-columns-preview").innerHTML = `
      <div><strong>${escapeHtml(tbl.table_name)}</strong> · <span style="color:var(--cyan)">${escapeHtml(tbl.layer)}</span> · ${fmtNum(tbl.row_count)} rows</div>
      <div class="schema-cols">
        ${tbl.columns
          .map(
            (c) =>
              `<span class="col-badge">${c.pk ? "🔑 " : ""}${escapeHtml(c.name)}<span>${escapeHtml(c.type)}</span></span>`
          )
          .join("")}
      </div>
    `;
  };

  renderPreview("fact_weekly_viewership");
  catEl.querySelectorAll(".catalog-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      catEl.querySelectorAll(".catalog-chip").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderPreview(btn.dataset.tbl);
    });
  });

  // Preset SQL queries
  const presetEl = document.getElementById("sql-preset-btns");
  presetEl.innerHTML = gov.preset_queries
    .map(
      (p, idx) =>
        `<button class="btn btn-secondary" data-preset-idx="${idx}">${escapeHtml(p.title)}</button>`
    )
    .join("");

  const sqlInput = document.getElementById("sql-input");
  if (!sqlInput.value.trim() && gov.preset_queries.length) {
    sqlInput.value = gov.preset_queries[0].sql;
    if (state.apiAvailable) runSqlPlayground();
  }

  presetEl.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.presetIdx);
      sqlInput.value = gov.preset_queries[idx].sql;
      runSqlPlayground();
    });
  });
}

async function runSqlPlayground() {
  const sql = document.getElementById("sql-input").value;
  const statusEl = document.getElementById("sql-status");
  const wrapEl = document.getElementById("sql-result-wrap");

  if (!state.apiAvailable) {
    statusEl.textContent = "Start server (`python3 server/app.py`) to run custom live SQL.";
    return;
  }

  statusEl.textContent = "Executing against tv_dw.db...";
  try {
    const res = await fetch("/api/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sql }),
    });
    const data = await res.json();
    if (!res.ok) {
      statusEl.textContent = `Error: ${data.error}`;
      wrapEl.innerHTML = "";
      return;
    }

    statusEl.textContent = `${data.row_count} rows returned in ${data.elapsed_ms} ms${data.truncated ? " (capped at 200)" : ""}`;
    if (!data.rows.length) {
      wrapEl.innerHTML = `<p class="card-sub">Query returned 0 rows.</p>`;
      return;
    }

    const ths = data.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join("");
    const trs = data.rows
      .map(
        (r) =>
          `<tr>${data.columns
            .map((c) => `<td>${escapeHtml(r[c] === null ? "NULL" : r[c])}</td>`)
            .join("")}</tr>`
      )
      .join("");
    wrapEl.innerHTML = `<table class="data-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
  } catch (err) {
    statusEl.textContent = `Request failed: ${err.message}`;
  }
}

/* --------------------------------------------------------------------------
   CSV Export Helper
   -------------------------------------------------------------------------- */
function exportLeaderboardCsv() {
  const rows = state.overviewData?.leaderboard;
  if (!rows || !rows.length) return;
  const cols = [
    "trp_rank_overall",
    "show_name",
    "channel_name",
    "distribution_type",
    "genre",
    "air_time_slot",
    "trp_rating",
    "trp_4w_ma",
    "trp_wow_delta",
    "ama_000s",
    "reach_000s",
    "tsv_minutes",
    "est_ad_revenue_cr",
  ];
  const lines = [cols.join(",")];
  rows.forEach((r) => {
    lines.push(cols.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(","));
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `indian_tv_trp_${state.market}_${state.week}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

init();
