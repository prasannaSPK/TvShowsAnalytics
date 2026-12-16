/**
 * Custom Zero-Dependency Interactive SVG Charting Library
 * Built specifically for Broadcast Viewership & TRP Analytics.
 */

export const PALETTE = [
  "#f59e0b", // Amber / Saffron
  "#22d3ee", // Electric Cyan
  "#10b981", // Emerald
  "#a78bfa", // Violet
  "#f43f5e", // Rose
  "#38bdf8", // Sky
  "#fb923c", // Orange
  "#e879f9", // Fuchsia
  "#94a3b8", // Slate
];

const tooltipEl = () => document.getElementById("chart-tooltip");

export function showTooltip(event, html) {
  const el = tooltipEl();
  if (!el) return;
  el.innerHTML = html;
  el.classList.remove("hidden");
  const pad = 14;
  let x = event.clientX + pad;
  let y = event.clientY + pad;
  const rect = el.getBoundingClientRect();
  if (x + rect.width > window.innerWidth - 10) x = event.clientX - rect.width - pad;
  if (y + rect.height > window.innerHeight - 10) y = event.clientY - rect.height - pad;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

export function hideTooltip() {
  const el = tooltipEl();
  if (el) el.classList.add("hidden");
}

function createSvg(width, height, className = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", height);
  if (className) svg.setAttribute("class", className);
  svg.style.display = "block";
  return svg;
}

export function renderSparkline(values, color = "#22d3ee") {
  if (!values || values.length < 2) {
    return `<span style="color:var(--text-dim)">—</span>`;
  }
  const w = 96;
  const h = 26;
  const pad = 3;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 0.1;

  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return [x.toFixed(1), y.toFixed(1)];
  });

  const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0]},${p[1]}`).join(" ");
  const last = pts[pts.length - 1];
  const trendColor = values[values.length - 1] >= values[0] ? "#10b981" : "#f43f5e";
  const stroke = color === "auto" ? trendColor : color;

  return `
    <svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="display:block;">
      <path d="${pathD}" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="${last[0]}" cy="${last[1]}" r="2.5" fill="${stroke}" />
    </svg>
  `;
}

export function renderDonutChart(container, items, legendContainer) {
  container.innerHTML = "";
  if (legendContainer) legendContainer.innerHTML = "";
  if (!items || !items.length) {
    container.innerHTML = `<p class="card-sub">No channel share data for filter.</p>`;
    return;
  }

  const size = 210;
  const cx = size / 2;
  const cy = size / 2;
  const r = 74;
  const strokeW = 24;
  const circ = 2 * Math.PI * r;
  const total = items.reduce((acc, d) => acc + (d.grp_share_pct || 0), 0) || 100;

  const svg = createSvg(size, size);
  svg.style.margin = "0 auto";
  svg.style.maxWidth = "210px";

  let offset = 0;
  items.forEach((item, idx) => {
    const val = item.grp_share_pct || 0;
    const len = (val / total) * circ;
    const color = PALETTE[idx % PALETTE.length];

    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", cx);
    circle.setAttribute("cy", cy);
    circle.setAttribute("r", r);
    circle.setAttribute("fill", "none");
    circle.setAttribute("stroke", color);
    circle.setAttribute("stroke-width", strokeW);
    circle.setAttribute("stroke-dasharray", `${Math.max(0, len - 2)} ${circ}`);
    circle.setAttribute("stroke-dashoffset", -offset);
    circle.setAttribute("transform", `rotate(-90 ${cx} ${cy})`);
    circle.style.cursor = "pointer";

    circle.addEventListener("mousemove", (e) => {
      showTooltip(
        e,
        `<div class="tooltip-title">${item.channel_name}</div>
         <div class="tooltip-row"><span>GRP Share</span><strong>${item.grp_share_pct}%</strong></div>
         <div class="tooltip-row"><span>Channel GRP</span><strong>${item.channel_grp}</strong></div>
         <div class="tooltip-row"><span>Tracked Shows</span><strong>${item.tracked_shows}</strong></div>
         <div class="tooltip-row"><span>Dist.</span><strong>${item.distribution_type}</strong></div>`
      );
    });
    circle.addEventListener("mouseleave", hideTooltip);

    svg.appendChild(circle);
    offset += len;

    if (legendContainer) {
      const row = document.createElement("div");
      row.className = "legend-item";
      row.innerHTML = `
        <div class="legend-left">
          <span class="legend-swatch" style="background:${color}"></span>
          <span class="legend-name" title="${item.channel_name}">${item.channel_name}</span>
        </div>
        <span class="legend-val">${item.grp_share_pct}%</span>
      `;
      legendContainer.appendChild(row);
    }
  });

  // Center text
  const top = items[0];
  const t1 = document.createElementNS("http://www.w3.org/2000/svg", "text");
  t1.setAttribute("x", cx);
  t1.setAttribute("y", cy - 4);
  t1.setAttribute("text-anchor", "middle");
  t1.setAttribute("fill", "var(--text)");
  t1.setAttribute("font-size", "18");
  t1.setAttribute("font-weight", "700");
  t1.textContent = `${top.grp_share_pct}%`;

  const t2 = document.createElementNS("http://www.w3.org/2000/svg", "text");
  t2.setAttribute("x", cx);
  t2.setAttribute("y", cy + 14);
  t2.setAttribute("text-anchor", "middle");
  t2.setAttribute("fill", "var(--text-muted)");
  t2.setAttribute("font-size", "10");
  t2.textContent = top.channel_name;

  svg.appendChild(t1);
  svg.appendChild(t2);
  container.appendChild(svg);
}

export function renderHorizontalBars(container, items, labelKey, valueKey, suffix = "") {
  container.innerHTML = "";
  if (!items || !items.length) return;
  const maxVal = Math.max(...items.map((d) => d[valueKey] || 0), 1);

  const wrap = document.createElement("div");
  wrap.style.display = "flex";
  wrap.style.flexDirection = "column";
  wrap.style.gap = "9px";

  items.forEach((item, idx) => {
    const val = item[valueKey] || 0;
    const pct = Math.max(4, (val / maxVal) * 100);
    const color = PALETTE[idx % PALETTE.length];

    const row = document.createElement("div");
    row.innerHTML = `
      <div style="display:flex;justify-content:space-between;font-size:0.78rem;margin-bottom:3px;">
        <span style="font-weight:600">${item[labelKey]}</span>
        <span style="font-family:var(--font-mono);color:var(--text-muted)">${val}${suffix}</span>
      </div>
      <div style="height:8px;background:var(--bg-subtle);border-radius:999px;overflow:hidden;">
        <div style="width:${pct}%;height:100%;background:${color};border-radius:999px;"></div>
      </div>
    `;
    wrap.appendChild(row);
  });

  container.appendChild(wrap);
}

export function renderMultiLineChart(container, seriesList, options = {}) {
  container.innerHTML = "";
  const {
    yField = "trp_rating",
    yLabel = "TRP %",
    invertY = false,
    legendEl = null,
    selectedWeek = null,
    height = 310,
  } = options;

  if (legendEl) legendEl.innerHTML = "";
  if (!seriesList || !seriesList.length) {
    container.innerHTML = `<p class="card-sub" style="padding:24px;">No time-series data available for selection.</p>`;
    return;
  }

  // Build unified sorted x-axis weeks across all series
  const weekSet = new Map();
  seriesList.forEach((s) => {
    (s.points || []).forEach((p) => {
      if (!weekSet.has(p.barc_week)) {
        weekSet.set(p.barc_week, p);
      }
    });
  });
  const weeks = Array.from(weekSet.values()).sort((a, b) =>
    (a.week_start_date || a.barc_week).localeCompare(b.week_start_date || b.barc_week)
  );
  if (!weeks.length) return;

  const width = Math.max(container.clientWidth || 880, 620);
  const pad = { top: 20, right: 24, bottom: 34, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allVals = [];
  seriesList.forEach((s) => {
    (s.points || []).forEach((p) => {
      if (p[yField] !== null && p[yField] !== undefined) allVals.push(Number(p[yField]));
    });
  });
  let yMin = invertY ? 1 : Math.min(...allVals) * 0.85;
  let yMax = Math.max(...allVals) * (invertY ? 1.05 : 1.08);
  if (yMax <= yMin) yMax = yMin + 1;

  const xForIdx = (i) => pad.left + (i / Math.max(1, weeks.length - 1)) * plotW;
  const yForVal = (v) => {
    const ratio = (v - yMin) / (yMax - yMin);
    return invertY ? pad.top + ratio * plotH : pad.top + (1 - ratio) * plotH;
  };

  const svg = createSvg(width, height);

  // Shade IPL season weeks
  const iplIndices = weeks
    .map((w, i) => (w.is_ipl_season === 1 ? i : -1))
    .filter((i) => i >= 0);
  if (iplIndices.length >= 2) {
    const x1 = xForIdx(iplIndices[0]);
    const x2 = xForIdx(iplIndices[iplIndices.length - 1]);
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", x1);
    rect.setAttribute("y", pad.top);
    rect.setAttribute("width", Math.max(4, x2 - x1));
    rect.setAttribute("height", plotH);
    rect.setAttribute("fill", "rgba(167, 139, 250, 0.09)");
    svg.appendChild(rect);

    const lbl = document.createElementNS("http://www.w3.org/2000/svg", "text");
    lbl.setAttribute("x", (x1 + x2) / 2);
    lbl.setAttribute("y", pad.top + 13);
    lbl.setAttribute("text-anchor", "middle");
    lbl.setAttribute("fill", "#a78bfa");
    lbl.setAttribute("font-size", "10");
    lbl.setAttribute("font-weight", "600");
    lbl.textContent = "IPL Season";
    svg.appendChild(lbl);
  }

  // Horizontal gridlines & Y ticks
  const tickCount = 5;
  for (let i = 0; i <= tickCount; i++) {
    const val = yMin + (i / tickCount) * (yMax - yMin);
    const y = yForVal(val);
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", pad.left);
    line.setAttribute("x2", width - pad.right);
    line.setAttribute("y1", y);
    line.setAttribute("y2", y);
    line.setAttribute("stroke", "var(--border)");
    line.setAttribute("stroke-dasharray", "3 3");
    svg.appendChild(line);

    const txt = document.createElementNS("http://www.w3.org/2000/svg", "text");
    txt.setAttribute("x", pad.left - 8);
    txt.setAttribute("y", y + 4);
    txt.setAttribute("text-anchor", "end");
    txt.setAttribute("fill", "var(--text-dim)");
    txt.setAttribute("font-size", "10");
    txt.textContent = yField === "ama_000s" ? `${Math.round(val / 1000)}M` : invertY ? `#${Math.round(val)}` : val.toFixed(1);
    svg.appendChild(txt);
  }

  // X-axis ticks (every ~6 weeks)
  weeks.forEach((w, i) => {
    if (i % 6 === 0 || i === weeks.length - 1) {
      const x = xForIdx(i);
      const txt = document.createElementNS("http://www.w3.org/2000/svg", "text");
      txt.setAttribute("x", x);
      txt.setAttribute("y", height - 10);
      txt.setAttribute("text-anchor", "middle");
      txt.setAttribute("fill", "var(--text-dim)");
      txt.setAttribute("font-size", "10");
      txt.textContent = w.barc_week.replace("2025-", "'25 ").replace("2026-", "");
      svg.appendChild(txt);
    }
  });

  // Highlight selectedWeek marker
  if (selectedWeek) {
    const sIdx = weeks.findIndex((w) => w.barc_week === selectedWeek);
    if (sIdx >= 0) {
      const sx = xForIdx(sIdx);
      const sLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
      sLine.setAttribute("x1", sx);
      sLine.setAttribute("x2", sx);
      sLine.setAttribute("y1", pad.top);
      sLine.setAttribute("y2", height - pad.bottom);
      sLine.setAttribute("stroke", "rgba(245, 158, 11, 0.55)");
      sLine.setAttribute("stroke-width", "1.5");
      sLine.setAttribute("stroke-dasharray", "4 3");
      svg.appendChild(sLine);
    }
  }

  const weekIndexMap = new Map(weeks.map((w, i) => [w.barc_week, i]));

  // Draw series lines
  seriesList.forEach((series, sIdx) => {
    const color = PALETTE[sIdx % PALETTE.length];
    const pts = (series.points || [])
      .filter((p) => p[yField] !== null && p[yField] !== undefined)
      .map((p) => ({
        x: xForIdx(weekIndexMap.get(p.barc_week)),
        y: yForVal(Number(p[yField])),
        raw: p,
      }));

    if (pts.length > 1) {
      const pathD = pts
        .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(" ");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathD);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", color);
      path.setAttribute("stroke-width", "2.2");
      path.setAttribute("stroke-linejoin", "round");
      svg.appendChild(path);
    }

    // Highlight event spikes
    pts.forEach((p) => {
      if (p.raw.is_special_event === 1) {
        const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        dot.setAttribute("cx", p.x);
        dot.setAttribute("cy", p.y);
        dot.setAttribute("r", "4");
        dot.setAttribute("fill", color);
        dot.setAttribute("stroke", "var(--bg-card)");
        dot.setAttribute("stroke-width", "1.5");
        svg.appendChild(dot);
      }
    });

    if (legendEl) {
      const item = document.createElement("span");
      item.style.display = "inline-flex";
      item.style.alignItems = "center";
      item.style.gap = "6px";
      item.innerHTML = `<span class="legend-swatch" style="background:${color}"></span><span>${series.show_name || series.label}</span>`;
      legendEl.appendChild(item);
    }
  });

  // Hover crosshair overlay
  const hoverLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
  hoverLine.setAttribute("y1", pad.top);
  hoverLine.setAttribute("y2", height - pad.bottom);
  hoverLine.setAttribute("stroke", "var(--text-muted)");
  hoverLine.setAttribute("stroke-width", "1");
  hoverLine.style.display = "none";
  svg.appendChild(hoverLine);

  const overlay = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  overlay.setAttribute("x", pad.left);
  overlay.setAttribute("y", pad.top);
  overlay.setAttribute("width", plotW);
  overlay.setAttribute("height", plotH);
  overlay.setAttribute("fill", "transparent");
  overlay.style.cursor = "crosshair";

  overlay.addEventListener("mousemove", (e) => {
    const rect = svg.getBoundingClientRect();
    const scaleX = width / rect.width;
    const mx = (e.clientX - rect.left) * scaleX;
    const rel = Math.max(0, Math.min(1, (mx - pad.left) / plotW));
    const wIdx = Math.round(rel * (weeks.length - 1));
    const wk = weeks[wIdx];
    const hx = xForIdx(wIdx);

    hoverLine.setAttribute("x1", hx);
    hoverLine.setAttribute("x2", hx);
    hoverLine.style.display = "block";

    const rowsHtml = seriesList
      .map((s, idx) => {
        const pt = (s.points || []).find((p) => p.barc_week === wk.barc_week);
        if (!pt) return "";
        const valStr =
          yField === "ama_000s"
            ? `${Number(pt[yField]).toLocaleString()}k`
            : yField === "trp_rank_overall"
            ? `#${pt[yField]}`
            : `${pt[yField]}%`;
        const ev = pt.event_tag ? ` <em style="color:#f59e0b">(${pt.event_tag})</em>` : "";
        return `<div class="tooltip-row">
          <span><span style="color:${PALETTE[idx % PALETTE.length]}">●</span> ${s.show_name || s.label}${ev}</span>
          <strong>${valStr}</strong>
        </div>`;
      })
      .filter(Boolean)
      .join("");

    showTooltip(
      e,
      `<div class="tooltip-title">${wk.barc_week} (${wk.week_start_date})</div>${rowsHtml}`
    );
  });

  overlay.addEventListener("mouseleave", () => {
    hoverLine.style.display = "none";
    hideTooltip();
  });

  svg.appendChild(overlay);
  container.appendChild(svg);
}

export function renderScatterPlot(container, rows) {
  container.innerHTML = "";
  if (!rows || !rows.length) return;

  const width = Math.max(container.clientWidth || 560, 440);
  const height = 340;
  const pad = { top: 24, right: 24, bottom: 42, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const vals = rows.flatMap((r) => [r.hsm_rural_trp || 0, r.hsm_urban_trp || 0]);
  const maxV = Math.ceil(Math.max(...vals, 3.0) * 10) / 10 + 0.2;
  const minV = 0;

  const xPos = (v) => pad.left + ((v - minV) / (maxV - minV)) * plotW;
  const yPos = (v) => pad.top + (1 - (v - minV) / (maxV - minV)) * plotH;

  const svg = createSvg(width, height);

  // Grid & axes
  for (let i = 0; i <= 4; i++) {
    const v = (i / 4) * maxV;
    const x = xPos(v);
    const y = yPos(v);

    const hLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
    hLine.setAttribute("x1", pad.left);
    hLine.setAttribute("x2", width - pad.right);
    hLine.setAttribute("y1", y);
    hLine.setAttribute("y2", y);
    hLine.setAttribute("stroke", "var(--border)");
    svg.appendChild(hLine);

    const yLbl = document.createElementNS("http://www.w3.org/2000/svg", "text");
    yLbl.setAttribute("x", pad.left - 8);
    yLbl.setAttribute("y", y + 4);
    yLbl.setAttribute("text-anchor", "end");
    yLbl.setAttribute("fill", "var(--text-dim)");
    yLbl.setAttribute("font-size", "10");
    yLbl.textContent = v.toFixed(1);
    svg.appendChild(yLbl);

    const xLbl = document.createElementNS("http://www.w3.org/2000/svg", "text");
    xLbl.setAttribute("x", x);
    xLbl.setAttribute("y", height - 18);
    xLbl.setAttribute("text-anchor", "middle");
    xLbl.setAttribute("fill", "var(--text-dim)");
    xLbl.setAttribute("font-size", "10");
    xLbl.textContent = v.toFixed(1);
    svg.appendChild(xLbl);
  }

  // Parity line y = x
  const diag = document.createElementNS("http://www.w3.org/2000/svg", "line");
  diag.setAttribute("x1", xPos(0));
  diag.setAttribute("y1", yPos(0));
  diag.setAttribute("x2", xPos(maxV));
  diag.setAttribute("y2", yPos(maxV));
  diag.setAttribute("stroke", "rgba(245, 158, 11, 0.45)");
  diag.setAttribute("stroke-dasharray", "5 4");
  svg.appendChild(diag);

  // Axis Titles
  const xTitle = document.createElementNS("http://www.w3.org/2000/svg", "text");
  xTitle.setAttribute("x", pad.left + plotW / 2);
  xTitle.setAttribute("y", height - 3);
  xTitle.setAttribute("text-anchor", "middle");
  xTitle.setAttribute("fill", "var(--text-muted)");
  xTitle.setAttribute("font-size", "11");
  xTitle.textContent = "HSM Rural 2+ Avg TRP (%) →";
  svg.appendChild(xTitle);

  const yTitle = document.createElementNS("http://www.w3.org/2000/svg", "text");
  yTitle.setAttribute("x", 14);
  yTitle.setAttribute("y", pad.top + plotH / 2);
  yTitle.setAttribute("text-anchor", "middle");
  yTitle.setAttribute("fill", "var(--text-muted)");
  yTitle.setAttribute("font-size", "11");
  yTitle.setAttribute("transform", `rotate(-90 14 ${pad.top + plotH / 2})`);
  yTitle.textContent = "HSM Urban 15+ NCCS ABC TRP (%) →";
  svg.appendChild(yTitle);

  const maxAma = Math.max(...rows.map((r) => r.all_india_ama_000s || 1000), 1);

  rows.forEach((r) => {
    const cx = xPos(r.hsm_rural_trp || 0);
    const cy = yPos(r.hsm_urban_trp || 0);
    const rad = 5 + Math.sqrt((r.all_india_ama_000s || 1000) / maxAma) * 11;
    const color = r.distribution_type === "FTA" ? "#10b981" : "#22d3ee";

    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", cx);
    circle.setAttribute("cy", cy);
    circle.setAttribute("r", rad.toFixed(1));
    circle.setAttribute("fill", color);
    circle.setAttribute("fill-opacity", "0.72");
    circle.setAttribute("stroke", "var(--bg-card)");
    circle.setAttribute("stroke-width", "1.5");
    circle.style.cursor = "pointer";

    circle.addEventListener("mousemove", (e) => {
      showTooltip(
        e,
        `<div class="tooltip-title">${r.show_name}</div>
         <div class="tooltip-row"><span>Channel</span><strong>${r.channel_name} (${r.distribution_type})</strong></div>
         <div class="tooltip-row"><span>Urban 15+ TRP</span><strong>${r.hsm_urban_trp}%</strong></div>
         <div class="tooltip-row"><span>Rural 2+ TRP</span><strong>${r.hsm_rural_trp}%</strong></div>
         <div class="tooltip-row"><span>Urban Skew Idx</span><strong>${r.urban_skew_index}</strong></div>`
      );
    });
    circle.addEventListener("mouseleave", hideTooltip);
    svg.appendChild(circle);

    // Label key outliers
    if (r.hsm_ur_trp >= 2.1 || r.urban_skew_index <= 0.7 || r.urban_skew_index >= 1.45) {
      const lbl = document.createElementNS("http://www.w3.org/2000/svg", "text");
      lbl.setAttribute("x", cx + rad + 4);
      lbl.setAttribute("y", cy + 3);
      lbl.setAttribute("fill", "var(--text)");
      lbl.setAttribute("font-size", "10");
      lbl.textContent = r.show_name.split(" ")[0];
      svg.appendChild(lbl);
    }
  });

  container.appendChild(svg);
}
