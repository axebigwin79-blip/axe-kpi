const sheetUrl = "https://docs.google.com/spreadsheets/d/1niIltMCE42NM2_v4So_eQuVtdB7sxssocwk9A2pMo5g/export?format=csv";
const refreshMs = 60000;

const colors = {
  blue: "#1f7aff",
  cyan: "#00b8d9",
  green: "#16b364",
  orange: "#ff9f1c",
  pink: "#f72585",
  violet: "#7c3aed",
  red: "#f04438",
  ink: "#16213e",
  muted: "#657085",
  grid: "rgba(22, 33, 62, 0.1)",
};

const canvases = {
  trend: document.getElementById("trendChart"),
  funnel: document.getElementById("funnelChart"),
  cost: document.getElementById("costChart"),
};

const els = {
  status: document.getElementById("status"),
  refreshBtn: document.getElementById("refreshBtn"),
  kpiGrid: document.getElementById("kpiGrid"),
  miniMetrics: document.getElementById("miniMetrics"),
  topDays: document.getElementById("topDays"),
  dataRows: document.getElementById("dataRows"),
  lastUpdated: document.getElementById("lastUpdated"),
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"' && quoted && next === '"') {
      value += '"';
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") i += 1;
      row.push(value);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  if (value || row.length) {
    row.push(value);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  }

  return rows;
}

function toNumber(value) {
  if (value === undefined || value === null) return 0;
  const clean = String(value)
    .replace(/฿/g, "")
    .replace(/,/g, "")
    .replace(/%/g, "")
    .trim();
  if (!clean || clean.includes("#DIV/0")) return 0;
  const parsed = Number(clean);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatNumber(value, digits = 0) {
  return new Intl.NumberFormat("th-TH", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value || 0);
}

function formatMoney(value, digits = 0) {
  return new Intl.NumberFormat("th-TH", {
    style: "currency",
    currency: "THB",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value || 0);
}

function formatPercent(value, digits = 1) {
  return `${formatNumber(value * 100, digits)}%`;
}

function parseData(rows) {
  const header = rows[0] || [];
  const data = [];
  let totalRow = null;

  for (const row of rows.slice(1)) {
    const first = (row[0] || "").trim();
    if (first === "รวม") {
      totalRow = row;
      continue;
    }
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(first)) continue;

    const item = {
      date: first,
      result: toNumber(row[1]),
      reach: toNumber(row[2]),
      impressions: toNumber(row[3]),
      spend: toNumber(row[4]),
      signup: toNumber(row[5]),
      signupDeposit: toNumber(row[6]),
      firstDeposit: toNumber(row[7]),
      costPerFirstDeposit: toNumber(row[8]),
      totalDeposit: toNumber(row[9]),
      note: row[10] || "",
    };

    if (
      item.result ||
      item.reach ||
      item.impressions ||
      item.spend ||
      item.signup ||
      item.signupDeposit ||
      item.firstDeposit ||
      item.totalDeposit
    ) {
      data.push(item);
    }
  }

  const totals = totalRow
    ? {
        result: toNumber(totalRow[1]),
        reach: toNumber(totalRow[2]),
        impressions: toNumber(totalRow[3]),
        spend: toNumber(totalRow[4]),
        signup: toNumber(totalRow[5]),
        signupDeposit: toNumber(totalRow[6]),
        firstDeposit: toNumber(totalRow[7]),
        costPerFirstDeposit: toNumber(totalRow[8]),
        totalDeposit: toNumber(totalRow[9]),
      }
    : data.reduce(
        (sum, item) => {
          Object.keys(sum).forEach((key) => {
            sum[key] += item[key] || 0;
          });
          return sum;
        },
        {
          result: 0,
          reach: 0,
          impressions: 0,
          spend: 0,
          signup: 0,
          signupDeposit: 0,
          firstDeposit: 0,
          totalDeposit: 0,
          costPerFirstDeposit: 0,
        },
      );

  totals.roas = totals.spend ? totals.totalDeposit / totals.spend : 0;
  totals.ctr = totals.impressions ? totals.result / totals.impressions : 0;
  totals.signupRate = totals.result ? totals.signup / totals.result : 0;
  totals.depositRate = totals.signup ? totals.signupDeposit / totals.signup : 0;
  totals.avgCostPerResult = totals.result ? totals.spend / totals.result : 0;
  totals.avgCostPerFirstDeposit = totals.signupDeposit ? (totals.spend - totals.firstDeposit) / totals.signupDeposit : 0;

  return { header, data, totals };
}

function setStatus(text, state = "") {
  els.status.className = `status-pill ${state}`;
  els.status.textContent = text;
}

function fitCanvas(canvas) {
  const ratio = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(rect.width * ratio));
  canvas.height = Math.max(1, Math.round(Number(canvas.getAttribute("height")) * ratio));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, width: rect.width, height: Number(canvas.getAttribute("height")) };
}

function drawAxis(ctx, left, top, width, height, maxValue) {
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  ctx.fillStyle = colors.muted;
  ctx.font = "12px Inter, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let i = 0; i <= 4; i += 1) {
    const y = top + (height / 4) * i;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + width, y);
    ctx.stroke();
    const label = maxValue * (1 - i / 4);
    ctx.fillText(formatNumber(label), left - 8, y);
  }
}

function drawLine(ctx, points, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.stroke();
  points.forEach((point) => {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "white";
    ctx.stroke();
  });
}

function drawTrend(data) {
  const { ctx, width, height } = fitCanvas(canvases.trend);
  ctx.clearRect(0, 0, width, height);
  const pad = { left: 58, right: 22, top: 16, bottom: 40 };
  const chartW = width - pad.left - pad.right;
  const chartH = height - pad.top - pad.bottom;
  const maxValue = Math.max(1, ...data.flatMap((d) => [d.spend, d.totalDeposit]));
  drawAxis(ctx, pad.left, pad.top, chartW, chartH, maxValue);

  const pointFor = (item, value) => {
    const index = data.indexOf(item);
    const x = pad.left + (data.length === 1 ? chartW / 2 : (chartW / (data.length - 1)) * index);
    const y = pad.top + chartH - (value / maxValue) * chartH;
    return { x, y };
  };

  drawLine(ctx, data.map((item) => pointFor(item, item.spend)), colors.pink);
  drawLine(ctx, data.map((item) => pointFor(item, item.totalDeposit)), colors.green);

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = "700 12px Inter, sans-serif";
  ctx.fillStyle = colors.pink;
  ctx.fillText("ใช้จ่าย", pad.left, height - 25);
  ctx.fillStyle = colors.green;
  ctx.fillText("ยอดฝากรวม", pad.left + 78, height - 25);

  ctx.fillStyle = colors.muted;
  ctx.textAlign = "center";
  ctx.font = "11px Inter, sans-serif";
  data.forEach((item, index) => {
    if (index % Math.ceil(data.length / 8) === 0 || index === data.length - 1) {
      const x = pad.left + (data.length === 1 ? chartW / 2 : (chartW / (data.length - 1)) * index);
      ctx.fillText(item.date.slice(0, 5), x, height - 16);
    }
  });
}

function drawFunnel(totals) {
  const { ctx, width, height } = fitCanvas(canvases.funnel);
  ctx.clearRect(0, 0, width, height);
  const items = [
    { label: "ผลลัพธ์", value: totals.result, color: colors.blue },
    { label: "สมัคร", value: totals.signup, color: colors.cyan },
    { label: "สมัครฝาก", value: totals.signupDeposit, color: colors.orange },
  ];
  const max = Math.max(1, ...items.map((item) => item.value));
  const barH = 34;
  const gap = 18;
  const left = 92;
  const usable = width - left - 56;
  ctx.font = "700 13px Inter, sans-serif";
  items.forEach((item, index) => {
    const y = 22 + index * (barH + gap);
    const w = Math.max(8, (item.value / max) * usable);
    ctx.fillStyle = colors.muted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(item.label, left - 14, y + barH / 2);
    ctx.fillStyle = "rgba(22, 33, 62, 0.07)";
    roundRect(ctx, left, y, usable, barH, 8);
    ctx.fill();
    const grad = ctx.createLinearGradient(left, 0, left + w, 0);
    grad.addColorStop(0, item.color);
    grad.addColorStop(1, colors.green);
    ctx.fillStyle = grad;
    roundRect(ctx, left, y, w, barH, 8);
    ctx.fill();
    ctx.fillStyle = colors.ink;
    ctx.textAlign = "left";
    ctx.fillText(formatNumber(item.value), left + w + 10, y + barH / 2);
  });
}

function drawCost(data) {
  const { ctx, width, height } = fitCanvas(canvases.cost);
  ctx.clearRect(0, 0, width, height);
  const active = data.filter((item) => item.signupDeposit > 0 || item.costPerFirstDeposit > 0);
  const pad = { left: 58, right: 20, top: 18, bottom: 38 };
  const chartW = width - pad.left - pad.right;
  const chartH = height - pad.top - pad.bottom;
  const maxValue = Math.max(1, ...active.map((item) => Math.abs(item.costPerFirstDeposit)));
  drawAxis(ctx, pad.left, pad.top, chartW, chartH, maxValue);
  const barW = Math.max(5, chartW / Math.max(active.length, 1) - 7);
  active.forEach((item, index) => {
    const x = pad.left + (chartW / active.length) * index + 3;
    const val = Math.max(0, item.costPerFirstDeposit);
    const h = (val / maxValue) * chartH;
    const grad = ctx.createLinearGradient(0, pad.top + chartH - h, 0, pad.top + chartH);
    grad.addColorStop(0, colors.orange);
    grad.addColorStop(1, colors.violet);
    ctx.fillStyle = grad;
    roundRect(ctx, x, pad.top + chartH - h, barW, h, 7);
    ctx.fill();
  });
  ctx.fillStyle = colors.muted;
  ctx.textAlign = "center";
  ctx.font = "11px Inter, sans-serif";
  active.forEach((item, index) => {
    if (index % Math.ceil(active.length / 7) === 0 || index === active.length - 1) {
      const x = pad.left + (chartW / active.length) * index + barW / 2;
      ctx.fillText(item.date.slice(0, 5), x, height - 16);
    }
  });
}

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function renderKpis(totals, data) {
  const lastDay = data[data.length - 1];
  const cards = [
    { label: "ผลลัพธ์รวม", value: formatNumber(totals.result), note: `ล่าสุด ${lastDay?.date || "-"}`, color: colors.blue },
    { label: "ใช้จ่ายรวม", value: formatMoney(totals.spend), note: `${formatMoney(totals.avgCostPerResult, 2)} ต่อผลลัพธ์`, color: colors.pink },
    { label: "ยอดฝากรวม", value: formatMoney(totals.totalDeposit), note: `ROAS ${formatNumber(totals.roas, 2)}x`, color: colors.green },
    { label: "สมัคร", value: formatNumber(totals.signup), note: `สมัครต่อผลลัพธ์ ${formatPercent(totals.signupRate)}`, color: colors.cyan },
    { label: "สมัครฝาก", value: formatNumber(totals.signupDeposit), note: `ฝากต่อสมัคร ${formatPercent(totals.depositRate)}`, color: colors.orange },
    { label: "ยอดฝากแรก", value: formatMoney(totals.firstDeposit), note: `ต้นทุนเฉลี่ย ${formatMoney(totals.avgCostPerFirstDeposit, 2)}`, color: colors.violet },
  ];

  els.kpiGrid.innerHTML = cards
    .map(
      (card) => `
        <article class="kpi-card" style="--accent:${card.color}">
          <div class="kpi-label">${card.label}</div>
          <div class="kpi-value">${card.value}</div>
          <div class="kpi-note">${card.note}</div>
        </article>
      `,
    )
    .join("");
}

function renderMini(totals) {
  els.miniMetrics.innerHTML = [
    ["ROAS", `${formatNumber(totals.roas, 2)}x`],
    ["ผลลัพธ์ต่ออิมเพรสชั่น", formatPercent(totals.ctr, 2)],
    ["ต้นทุนต่อผลลัพธ์", formatMoney(totals.avgCostPerResult, 2)],
    ["ต้นทุนต่อฝากแรก", formatMoney(totals.avgCostPerFirstDeposit, 2)],
  ]
    .map(([label, value]) => `<div class="mini"><strong>${value}</strong><span>${label}</span></div>`)
    .join("");
}

function renderTopDays(data) {
  const top = [...data].sort((a, b) => b.totalDeposit - a.totalDeposit).slice(0, 5);
  const max = Math.max(1, ...top.map((item) => item.totalDeposit));
  els.topDays.innerHTML = top
    .map(
      (item) => `
        <div class="day-row">
          <strong>${item.date.slice(0, 5)}</strong>
          <div class="bar-track"><div class="bar-fill" style="--value:${(item.totalDeposit / max) * 100}%"></div></div>
          <strong>${formatMoney(item.totalDeposit)}</strong>
        </div>
      `,
    )
    .join("");
}

function renderTable(data) {
  els.dataRows.innerHTML = data
    .map((item) => {
      const roas = item.spend ? item.totalDeposit / item.spend : 0;
      return `
        <tr>
          <td>${item.date}</td>
          <td>${formatNumber(item.result)}</td>
          <td>${formatNumber(item.reach)}</td>
          <td>${formatNumber(item.impressions)}</td>
          <td>${formatMoney(item.spend, 2)}</td>
          <td>${formatNumber(item.signup)}</td>
          <td>${formatNumber(item.signupDeposit)}</td>
          <td>${formatMoney(item.firstDeposit, 2)}</td>
          <td>${formatMoney(item.totalDeposit, 2)}</td>
          <td class="${roas >= 1 ? "positive" : "negative"}">${formatNumber(roas, 2)}x</td>
        </tr>
      `;
    })
    .join("");
}

function renderDashboard(parsed) {
  renderKpis(parsed.totals, parsed.data);
  renderMini(parsed.totals);
  renderTopDays(parsed.data);
  renderTable(parsed.data);
  drawTrend(parsed.data);
  drawFunnel(parsed.totals);
  drawCost(parsed.data);
  els.lastUpdated.textContent = `อัปเดตล่าสุด ${new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date())}`;
}

async function loadDashboard() {
  try {
    setStatus("กำลังดึงข้อมูล", "loading");
    const response = await fetch(`${sheetUrl}&cacheBust=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`โหลดข้อมูลไม่สำเร็จ ${response.status}`);
    const csv = await response.text();
    const parsed = parseData(parseCsv(csv));
    if (!parsed.data.length) throw new Error("ไม่พบแถวข้อมูลรายวัน");
    renderDashboard(parsed);
    setStatus(`ออนไลน์ รีเฟรชทุก ${refreshMs / 1000} วินาที`);
  } catch (error) {
    console.error(error);
    setStatus("เชื่อมต่อชีตไม่ได้", "error");
  }
}

els.refreshBtn.addEventListener("click", loadDashboard);
window.addEventListener("resize", () => loadDashboard());
loadDashboard();
setInterval(loadDashboard, refreshMs);
