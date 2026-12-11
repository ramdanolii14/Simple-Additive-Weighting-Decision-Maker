use axum::{
    response::Html,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::net::SocketAddr;

#[derive(Deserialize, Debug)]
struct Criterion {
    weight: f64,
    c_type: String,
}

#[derive(Deserialize, Debug)]
struct Alternative {
    name: String,
    scores: Vec<f64>,
}

#[derive(Deserialize, Debug)]
struct SawRequest {
    criteria: Vec<Criterion>,
    alternatives: Vec<Alternative>,
}

#[derive(Serialize)]
struct RankedResult {
    rank: usize,
    alternative_name: String,
    normalized_scores: Vec<f64>,
    final_score: f64,
}

#[derive(Serialize)]
struct SawResponse {
    normalized_weights: Vec<f64>,
    results: Vec<RankedResult>,
}

fn calculate_saw(payload: SawRequest) -> Result<SawResponse, String> {
    let num_criteria = payload.criteria.len();
    let num_alternatives = payload.alternatives.len();

    if num_criteria == 0 || num_alternatives == 0 {
        return Err("Kriteria dan pilihan belum lengkap.".to_string());
    }

    let total_weight: f64 = payload.criteria.iter().map(|c| c.weight).sum();
    if total_weight <= 0.0 {
        return Err("Total bobot harus lebih dari 0.".to_string());
    }

    let normalized_weights: Vec<f64> = payload
        .criteria
        .iter()
        .map(|c| c.weight / total_weight)
        .collect();

    let mut max_vals = vec![f64::NEG_INFINITY; num_criteria];
    let mut min_vals = vec![f64::INFINITY; num_criteria];

    for alt in &payload.alternatives {
        if alt.scores.len() != num_criteria {
            return Err("Jumlah nilai pilihan tidak sesuai dengan jumlah kriteria.".to_string());
        }
        for (j, &val) in alt.scores.iter().enumerate() {
            if val <= 0.0 {
                return Err(format!("Nilai pada {} harus lebih dari 0.", alt.name));
            }
            if val > max_vals[j] {
                max_vals[j] = val;
            }
            if val < min_vals[j] {
                min_vals[j] = val;
            }
        }
    }

    let mut results: Vec<RankedResult> = Vec::with_capacity(num_alternatives);

    for alt in &payload.alternatives {
        let mut norm_row = Vec::with_capacity(num_criteria);
        let mut final_score = 0.0;

        for (j, &val) in alt.scores.iter().enumerate() {
            let r_ij = if payload.criteria[j].c_type == "cost" {
                min_vals[j] / val
            } else {
                val / max_vals[j]
            };
            norm_row.push((r_ij * 10000.0).round() / 10000.0);
            final_score += r_ij * normalized_weights[j];
        }

        results.push(RankedResult {
            rank: 0,
            alternative_name: alt.name.clone(),
            normalized_scores: norm_row,
            final_score: (final_score * 10000.0).round() / 10000.0,
        });
    }

    results.sort_by(|a, b| b.final_score.partial_cmp(&a.final_score).unwrap());

    for (idx, res) in results.iter_mut().enumerate() {
        res.rank = idx + 1;
    }

    Ok(SawResponse {
        normalized_weights: normalized_weights
            .into_iter()
            .map(|w| (w * 10000.0).round() / 10000.0)
            .collect(),
        results,
    })
}

async fn index_handler() -> Html<&'static str> {
    Html(HTML_TEMPLATE)
}

async fn calculate_handler(
    Json(payload): Json<SawRequest>,
) -> Result<Json<SawResponse>, (axum::http::StatusCode, String)> {
    match calculate_saw(payload) {
        Ok(res) => Ok(Json(res)),
        Err(err) => Err((axum::http::StatusCode::BAD_REQUEST, err)),
    }
}

#[tokio::main]
async fn main() {
    let app = Router::new()
        .route("/", get(index_handler))
        .route("/api/calculate", post(calculate_handler));

    let addr = SocketAddr::from(([127, 0, 0, 1], 3000));
    println!("Server berjalan di http://{}", addr);

    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}

const HTML_TEMPLATE: &str = r#"<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Simple Additive Weighting</title>
    <style>
        :root {
            --bg-page: #FAFAFA;
            --bg-card: #FFFFFF;
            --bg-subtle: #F4F4F5;
            --border: #E4E4E7;
            --text-main: #09090B;
            --text-muted: #71717A;
            --black: #18181B;
            --black-hover: #27272A;
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
        }

        body {
            background: var(--bg-page);
            color: var(--text-main);
            line-height: 1.5;
            padding: 40px 20px;
        }

        .container {
            max-width: 960px;
            margin: 0 auto;
        }

        header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding-bottom: 20px;
            margin-bottom: 24px;
            border-bottom: 1px solid var(--border);
            gap: 12px;
            flex-wrap: wrap;
        }

        header h1 {
            font-size: 22px;
            font-weight: 700;
            letter-spacing: -0.02em;
        }

        .nav-tabs {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 8px;
            margin-bottom: 24px;
            background: var(--bg-subtle);
            padding: 4px;
            border-radius: 8px;
            border: 1px solid var(--border);
        }

        .nav-tab {
            padding: 10px 14px;
            font-size: 13px;
            font-weight: 600;
            border: none;
            background: transparent;
            color: var(--text-muted);
            border-radius: 6px;
            cursor: pointer;
            transition: background 0.18s ease, color 0.18s ease;
        }

        .nav-tab.active {
            background: var(--bg-card);
            color: var(--text-main);
            box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
        }

        .panel {
            display: none;
            opacity: 0;
            transform: translateY(4px);
            transition: opacity 0.2s ease, transform 0.2s ease;
        }

        .panel.active {
            display: block;
            opacity: 1;
            transform: translateY(0);
        }

        .card {
            background: var(--bg-card);
            border: 1px solid var(--border);
            border-radius: 8px;
            padding: 24px;
            margin-bottom: 20px;
        }

        .card-top {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 18px;
            padding-bottom: 12px;
            border-bottom: 1px solid var(--bg-subtle);
            gap: 12px;
            flex-wrap: wrap;
        }

        .card-top h2 {
            font-size: 16px;
            font-weight: 600;
        }

        .validation-option {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            margin-top: 14px;
            padding: 12px 14px;
            background: var(--bg-subtle);
            border: 1px solid var(--border);
            border-radius: 6px;
            font-size: 13px;
            flex-wrap: wrap;
        }

        .checkbox-label {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            cursor: pointer;
            font-weight: 500;
            color: var(--text-main);
        }

        .checkbox-label input[type="checkbox"] {
            width: 16px;
            height: 16px;
            accent-color: var(--black);
            cursor: pointer;
        }

        .table-wrap {
            overflow-x: auto;
        }

        table {
            width: 100%;
            border-collapse: collapse;
            font-size: 14px;
        }

        th {
            text-align: left;
            font-size: 12px;
            font-weight: 600;
            color: var(--text-muted);
            background: var(--bg-subtle);
            padding: 10px 12px;
            border-bottom: 1px solid var(--border);
        }

        td {
            padding: 10px 12px;
            border-bottom: 1px solid var(--border);
        }

        input[type="text"],
        input[type="number"],
        select {
            width: 100%;
            padding: 8px 10px;
            border: 1px solid var(--border);
            border-radius: 6px;
            font-size: 14px;
            color: var(--text-main);
            background: var(--bg-card);
        }

        input:focus, select:focus {
            outline: none;
            border-color: var(--black);
        }

        .btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            padding: 8px 14px;
            font-size: 13px;
            font-weight: 500;
            border-radius: 6px;
            cursor: pointer;
            border: 1px solid transparent;
            transition: background 0.15s ease, color 0.15s ease;
        }

        .btn-outline {
            background: var(--bg-card);
            border-color: var(--border);
            color: var(--text-main);
        }

        .btn-outline:hover {
            background: var(--bg-subtle);
        }

        .btn-primary {
            background: var(--black);
            color: #FFFFFF;
            padding: 11px 20px;
            font-size: 14px;
            font-weight: 600;
        }

        .btn-primary:hover {
            background: var(--black-hover);
        }

        .btn-icon {
            background: transparent;
            color: var(--text-muted);
            padding: 6px 10px;
        }

        .btn-icon:hover {
            background: var(--bg-subtle);
            color: var(--text-main);
        }

        .code-tag {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 12px;
            font-weight: 600;
            background: var(--bg-subtle);
            padding: 4px 8px;
            border-radius: 4px;
        }

        .empty-state {
            text-align: center;
            padding: 36px 16px;
            color: var(--text-muted);
            font-size: 14px;
        }

        .footer-actions {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-top: 16px;
            gap: 12px;
            flex-wrap: wrap;
        }

        .action-group {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-wrap: wrap;
        }

        .error-msg {
            display: none;
            background: var(--bg-subtle);
            border-left: 3px solid var(--black);
            padding: 12px 14px;
            margin-bottom: 18px;
            font-size: 13px;
            border-radius: 4px;
        }

        .winner-box {
            background: var(--black);
            color: #FFFFFF;
            padding: 20px 24px;
            border-radius: 8px;
            margin-bottom: 20px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 16px;
            flex-wrap: wrap;
        }

        .winner-box .small {
            font-size: 12px;
            color: #A1A1AA;
        }

        .winner-box .name {
            font-size: 20px;
            font-weight: 700;
            margin-top: 2px;
        }

        .winner-box .score {
            font-size: 24px;
            font-weight: 700;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        }

        .rank-pill {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 24px;
            height: 24px;
            border-radius: 50%;
            font-size: 12px;
            font-weight: 700;
            background: var(--bg-subtle);
        }

        .rank-pill.top {
            background: var(--black);
            color: #FFFFFF;
        }

        .mono {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        }
    </style>
</head>
<body>
<div class="container">
    <header>
        <h1>Simple Additive Weighting</h1>
        <button class="btn btn-outline" onclick="clearCache()">Clear Cache</button>
    </header>

    <div class="nav-tabs">
        <button class="nav-tab active" id="tab-1" onclick="switchTab(1)">1. Kriteria</button>
        <button class="nav-tab" id="tab-2" onclick="switchTab(2)">2. Pilihan</button>
        <button class="nav-tab" id="tab-3" onclick="switchTab(3)">3. Hasil</button>
    </div>

    <div id="error-msg" class="error-msg"></div>

    <!-- MENU 1: KRITERIA -->
    <section class="panel active" id="panel-1">
        <div class="card">
            <div class="card-top">
                <h2>Kriteria (C1 – C<span id="c-total">0</span>)</h2>
                <button class="btn btn-outline" onclick="addCriterion()">+ Tambah Kriteria</button>
            </div>
            <div id="criteria-content"></div>
            <div class="validation-option">
                <label class="checkbox-label">
                    <input type="checkbox" id="require-100" onchange="toggleRequire100(this.checked)">
                    <span>Wajibkan total bobot = 100 sebelum ke menu Pilihan</span>
                </label>
                <span class="mono" style="font-size: 13px; color: var(--text-muted);" id="weight-sum">Total Bobot: 0 / 100</span>
            </div>
            <div class="footer-actions">
                <span></span>
                <button class="btn btn-primary" onclick="goToAlternatives()">Lanjut ke Pilihan</button>
            </div>
        </div>
    </section>

    <!-- MENU 2: PILIHAN -->
    <section class="panel" id="panel-2">
        <div class="card">
            <div class="card-top">
                <h2>Pilihan & Nilai</h2>
                <button class="btn btn-outline" onclick="addAlternative()">+ Tambah Pilihan</button>
            </div>
            <div id="matrix-content"></div>
            <div class="footer-actions">
                <button class="btn btn-outline" onclick="switchTab(1)">Kembali ke Kriteria</button>
                <button class="btn btn-primary" onclick="calculate()">Hitung Keputusan</button>
            </div>
        </div>
    </section>

    <!-- MENU 3: HASIL -->
    <section class="panel" id="panel-3">
        <div id="result-content"></div>
        <div class="footer-actions">
            <button class="btn btn-outline" onclick="switchTab(2)">Kembali ke Pilihan</button>
            <div class="action-group">
                <button class="btn btn-outline" onclick="exportCsv()">Ekspor CSV</button>
                <button class="btn btn-primary" onclick="calculate()">Hitung Ulang</button>
            </div>
        </div>
    </section>
</div>

<script>
    const CACHE_KEY = "saw_state_v1";

    let state = {
        activeTab: 1,
        requireWeight100: true,
        criteria: [],
        alternatives: [],
        lastResult: null
    };

    function saveCache() {
        localStorage.setItem(CACHE_KEY, JSON.stringify(state));
    }

    function loadCache() {
        const raw = localStorage.getItem(CACHE_KEY);
        if (!raw) return;
        try {
            const parsed = JSON.parse(raw);
            state = {
                activeTab: parsed.activeTab || 1,
                requireWeight100: typeof parsed.requireWeight100 === "boolean" ? parsed.requireWeight100 : true,
                criteria: Array.isArray(parsed.criteria) ? parsed.criteria : [],
                alternatives: Array.isArray(parsed.alternatives) ? parsed.alternatives : [],
                lastResult: parsed.lastResult || null
            };
        } catch (_) {
            localStorage.removeItem(CACHE_KEY);
        }
    }

    function clearCache() {
        localStorage.removeItem(CACHE_KEY);
        state = {
            activeTab: 1,
            requireWeight100: true,
            criteria: [],
            alternatives: [],
            lastResult: null
        };
        hideError();
        renderAll();
        switchTab(1);
    }

    function showError(msg) {
        const el = document.getElementById("error-msg");
        el.textContent = msg;
        el.style.display = "block";
    }

    function hideError() {
        const el = document.getElementById("error-msg");
        el.style.display = "none";
        el.textContent = "";
    }

    function getTotalWeight() {
        const rawSum = state.criteria.reduce((acc, c) => acc + (parseFloat(c.weight) || 0), 0);
        return Number(rawSum.toFixed(4));
    }

    function validateBeforeAlternatives() {
        if (!state.requireWeight100) return true;
        const total = getTotalWeight();
        if (Math.abs(total - 100) > 1e-6) {
            showError(`Total bobot harus bernilai 100 sebelum lanjut ke menu Pilihan (saat ini: ${total}).`);
            return false;
        }
        return true;
    }

    function goToAlternatives() {
        hideError();
        if (!validateBeforeAlternatives()) return;
        switchTab(2);
    }

    function toggleRequire100(checked) {
        state.requireWeight100 = checked;
        hideError();
        saveCache();
        updateWeightSum();
    }

    function switchTab(tabNum, force = false) {
        hideError();
        if (tabNum === 2 && !force && !validateBeforeAlternatives()) {
            tabNum = 1;
        }
        state.activeTab = tabNum;
        saveCache();

        for (let i = 1; i <= 3; i++) {
            document.getElementById(`tab-${i}`).classList.toggle("active", i === tabNum);
            document.getElementById(`panel-${i}`).classList.toggle("active", i === tabNum);
        }

        if (tabNum === 2) renderMatrix();
        if (tabNum === 3) renderResult();
    }

    function addCriterion() {
        state.criteria.push({
            name: "",
            weight: "",
            type: "benefit"
        });
        state.alternatives.forEach(alt => alt.scores.push(""));
        state.lastResult = null;
        hideError();
        saveCache();
        renderCriteria();
    }

    function removeCriterion(idx) {
        state.criteria.splice(idx, 1);
        state.alternatives.forEach(alt => alt.scores.splice(idx, 1));
        state.lastResult = null;
        hideError();
        saveCache();
        renderCriteria();
    }

    function updateCriterion(idx, field, val) {
        state.criteria[idx][field] = val;
        state.lastResult = null;
        hideError();
        saveCache();
        updateWeightSum();
    }

    function updateWeightSum() {
        const sum = getTotalWeight();
        const label = state.requireWeight100 ? `Total Bobot: ${sum} / 100` : `Total Bobot: ${sum}`;
        document.getElementById("weight-sum").textContent = label;
    }

    function addAlternative() {
        state.alternatives.push({
            name: "",
            scores: state.criteria.map(() => "")
        });
        state.lastResult = null;
        saveCache();
        renderMatrix();
    }

    function removeAlternative(idx) {
        state.alternatives.splice(idx, 1);
        state.lastResult = null;
        saveCache();
        renderMatrix();
    }

    function updateAltName(idx, val) {
        state.alternatives[idx].name = val;
        state.lastResult = null;
        saveCache();
    }

    function updateAltScore(altIdx, cIdx, val) {
        state.alternatives[altIdx].scores[cIdx] = val;
        state.lastResult = null;
        saveCache();
    }

    function renderCriteria() {
        document.getElementById("c-total").textContent = state.criteria.length;
        document.getElementById("require-100").checked = state.requireWeight100;
        const container = document.getElementById("criteria-content");

        if (state.criteria.length === 0) {
            container.innerHTML = `<div class="empty-state">Belum ada kriteria. Klik "+ Tambah Kriteria" untuk memulai.</div>`;
            updateWeightSum();
            return;
        }

        let rows = state.criteria.map((c, idx) => `
            <tr>
                <td style="width: 75px;"><span class="code-tag">C${idx + 1}</span></td>
                <td><input type="text" value="${escapeAttr(c.name)}" placeholder="Nama kriteria" oninput="updateCriterion(${idx}, 'name', this.value)"></td>
                <td style="width: 140px;"><input type="number" step="any" min="0" value="${escapeAttr(c.weight)}" placeholder="Bobot" oninput="updateCriterion(${idx}, 'weight', this.value)"></td>
                <td style="width: 160px;">
                    <select onchange="updateCriterion(${idx}, 'type', this.value)">
                        <option value="benefit" ${c.type === "benefit" ? "selected" : ""}>Benefit</option>
                        <option value="cost" ${c.type === "cost" ? "selected" : ""}>Cost</option>
                    </select>
                </td>
                <td style="width: 50px; text-align: right;">
                    <button class="btn btn-icon" onclick="removeCriterion(${idx})">✕</button>
                </td>
            </tr>
        `).join("");

        container.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Kode</th>
                            <th>Kriteria</th>
                            <th>Bobot</th>
                            <th>Tipe</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        `;
        updateWeightSum();
    }

    function renderMatrix() {
        const container = document.getElementById("matrix-content");

        if (state.criteria.length === 0) {
            container.innerHTML = `<div class="empty-state">Tambahkan minimal 1 kriteria terlebih dahulu pada menu 1.</div>`;
            return;
        }

        if (state.alternatives.length === 0) {
            container.innerHTML = `<div class="empty-state">Belum ada pilihan. Klik "+ Tambah Pilihan" untuk menambahkan.</div>`;
            return;
        }

        const headers = state.criteria.map((c, idx) => {
            const label = c.name.trim() ? `${escapeHtml(c.name)}` : "";
            return `<th>C${idx + 1}${label ? ` · ${label}` : ""}</th>`;
        }).join("");

        const rows = state.alternatives.map((alt, altIdx) => {
            const inputs = state.criteria.map((_, cIdx) => {
                const score = alt.scores[cIdx] !== undefined ? alt.scores[cIdx] : "";
                return `<td><input type="number" step="any" value="${escapeAttr(score)}" placeholder="0" oninput="updateAltScore(${altIdx}, ${cIdx}, this.value)"></td>`;
            }).join("");

            return `
                <tr>
                    <td style="min-width: 180px;"><input type="text" value="${escapeAttr(alt.name)}" placeholder="Nama pilihan" oninput="updateAltName(${altIdx}, this.value)"></td>
                    ${inputs}
                    <td style="width: 50px; text-align: right;">
                        <button class="btn btn-icon" onclick="removeAlternative(${altIdx})">✕</button>
                    </td>
                </tr>
            `;
        }).join("");

        container.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Pilihan</th>
                            ${headers}
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        `;
    }

    async function calculate() {
        hideError();

        const payload = {
            criteria: state.criteria.map(c => ({
                weight: parseFloat(c.weight),
                c_type: c.type
            })),
            alternatives: state.alternatives.map((a, idx) => ({
                name: a.name.trim() || `Pilihan ${idx + 1}`,
                scores: state.criteria.map((_, cIdx) => parseFloat(a.scores[cIdx]))
            }))
        };

        try {
            const res = await fetch("/api/calculate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            if (!res.ok) {
                const errText = await res.text();
                showError(errText);
                return;
            }

            const data = await res.json();
            state.lastResult = data;
            saveCache();
            switchTab(3, true);
        } catch (err) {
            showError(err.message);
        }
    }

    function escapeCsv(val) {
        const str = String(val ?? "");
        if (/[",\n\r]/.test(str)) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    }

    function exportCsv() {
        hideError();
        const data = state.lastResult;
        if (!data || !Array.isArray(data.results) || data.results.length === 0) {
            showError("Belum ada hasil perhitungan untuk diekspor.");
            return;
        }

        const critHeaders = state.criteria.map((c, idx) => {
            const cname = c.name.trim() ? ` (${c.name.trim()})` : "";
            return `C${idx + 1}${cname}`;
        });

        const headerRow = ["Rank", "Pilihan", ...critHeaders, "Skor Akhir"].map(escapeCsv).join(",");
        const bodyRows = data.results.map(item => {
            const scores = item.normalized_scores.map(s => s.toFixed(4));
            return [item.rank, item.alternative_name, ...scores, item.final_score.toFixed(4)]
                .map(escapeCsv)
                .join(",");
        });

        const csvContent = "\uFEFF" + [headerRow, ...bodyRows].join("\n");
        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");
        link.href = url;
        link.download = "hasil_saw.csv";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    function renderResult() {
        const container = document.getElementById("result-content");
        const data = state.lastResult;

        if (!data || !data.results || data.results.length === 0) {
            container.innerHTML = `<div class="card"><div class="empty-state">Belum ada hasil perhitungan.</div></div>`;
            return;
        }

        const top = data.results[0];
        const normHeaders = state.criteria.map((_, idx) => `<th>C${idx + 1}</th>`).join("");

        const rows = data.results.map(item => {
            const normCells = item.normalized_scores.map(s => `<td class="mono">${s.toFixed(4)}</td>`).join("");
            return `
                <tr>
                    <td><span class="rank-pill ${item.rank === 1 ? "top" : ""}">${item.rank}</span></td>
                    <td style="font-weight: ${item.rank === 1 ? "600" : "400"};">${escapeHtml(item.alternative_name)}</td>
                    ${normCells}
                    <td class="mono" style="text-align: right; font-weight: 700;">${item.final_score.toFixed(4)}</td>
                </tr>
            `;
        }).join("");

        container.innerHTML = `
            <div class="winner-box">
                <div>
                    <div class="small">Peringkat 1</div>
                    <div class="name">${escapeHtml(top.alternative_name)}</div>
                </div>
                <div class="score">${top.final_score.toFixed(4)}</div>
            </div>
            <div class="card">
                <div class="card-top">
                    <h2>Peringkat & Normalisasi</h2>
                </div>
                <div class="table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th>Rank</th>
                                <th>Pilihan</th>
                                ${normHeaders}
                                <th style="text-align: right;">Skor</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function escapeAttr(str) {
        return escapeHtml(str).replace(/'/g, "&#39;");
    }

    function renderAll() {
        renderCriteria();
        renderMatrix();
        renderResult();
    }

    loadCache();
    renderAll();
    switchTab(state.activeTab, true);
</script>
</body>
</html>
"#;