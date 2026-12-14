(() => {
  "use strict";

  const STORAGE_KEY = "saw-rework-workspace-v1";
  const LEGACY_KEY = "saw_state_v1";
  const COLORS = ["#18181b", "#3f3f46", "#52525b", "#71717a", "#8b8b94", "#a1a1aa", "#d4d4d8", "#e4e4e7"];
  const root = document.getElementById("app-root");
  const navigation = [
    { href: "/", label: "Dashboard", number: "00" },
    { href: "/alternatives", label: "Alternatif", number: "01" },
    { href: "/criteria", label: "Kriteria", number: "02" },
    { href: "/weights", label: "Bobot", number: "03" },
    { href: "/assessments", label: "Penilaian", number: "04" },
    { href: "/calculation", label: "Perhitungan", number: "05" },
    { href: "/results", label: "Hasil", number: "06" }
  ];

  const defaultCriteria = [
    { id: "c1", name: "Kemudahan Dipelajari", description: "Kemudahan memahami konsep, struktur, bahasa, dan cara penggunaan framework.", type: "benefit", weight: 25 },
    { id: "c2", name: "Dokumentasi dan Komunitas", description: "Kelengkapan dokumentasi, tutorial, forum, dan dukungan komunitas.", type: "benefit", weight: 20 },
    { id: "c3", name: "Prospek Karier", description: "Peluang penggunaan framework pada kebutuhan industri dan lowongan pekerjaan.", type: "benefit", weight: 25 },
    { id: "c4", name: "Performa dan Skalabilitas", description: "Kemampuan mendukung kinerja aplikasi dan peningkatan kebutuhan sistem.", type: "benefit", weight: 15 },
    { id: "c5", name: "Kebutuhan Sumber Daya", description: "Kebutuhan perangkat keras, memori, konfigurasi, dan lingkungan pengembangan.", type: "cost", weight: 15 }
  ];
  const defaultAlternatives = [
    { id: "a1", code: "A1", name: "Laravel", ecosystem: "PHP" },
    { id: "a2", code: "A2", name: "Django", ecosystem: "Python" },
    { id: "a3", code: "A3", name: "Flask", ecosystem: "Python" },
    { id: "a4", code: "A4", name: "Express.js", ecosystem: "Node.js / JavaScript" },
    { id: "a5", code: "A5", name: "Next.js", ecosystem: "React / JavaScript" },
    { id: "a6", code: "A6", name: "CodeIgniter", ecosystem: "PHP" },
    { id: "a7", code: "A7", name: "Spring Boot", ecosystem: "Java" }
  ];

  function defaultBayesianSmoothing() {
    return { enabled: false, priorStrength: 5, respondentCounts: {} };
  }

  function normalizeBayesianSmoothing(value) {
    const source = value && typeof value === "object" ? value : {};
    return {
      enabled: source.enabled === true,
      priorStrength: source.priorStrength === undefined ? 5 : source.priorStrength,
      respondentCounts: source.respondentCounts && typeof source.respondentCounts === "object"
        ? source.respondentCounts
        : {}
    };
  }

  function makeDefaultState() {
    const criteria = defaultCriteria.map(item => ({ ...item }));
    const alternatives = defaultAlternatives.map(item => ({ ...item }));
    const scores = {};
    alternatives.forEach(alt => {
      scores[alt.id] = {};
      criteria.forEach(criterion => { scores[alt.id][criterion.id] = ""; });
    });
    return {
      criteria, alternatives, scores, lastResult: null, requireWeight100: true,
      bayesianSmoothing: defaultBayesianSmoothing()
    };
  }

  function makeId(prefix) {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return prefix + "-" + window.crypto.randomUUID();
    }
    return prefix + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9);
  }

  function migrateLegacy(parsed) {
    const criteria = Array.isArray(parsed.criteria) ? parsed.criteria.map((item, index) => ({
      id: item.id || "c" + (index + 1),
      name: String(item.name || ""),
      description: String(item.description || ""),
      type: item.type === "cost" ? "cost" : "benefit",
      weight: Number.parseFloat(item.weight) || 0
    })) : [];
    const alternatives = Array.isArray(parsed.alternatives) ? parsed.alternatives.map((item, index) => ({
      id: item.id || "a" + (index + 1),
      code: item.code || "A" + (index + 1),
      name: String(item.name || ""),
      ecosystem: String(item.ecosystem || "")
    })) : [];
    const scores = {};
    alternatives.forEach((alternative, index) => {
      scores[alternative.id] = {};
      criteria.forEach((criterion, column) => {
        const oldValue = parsed.alternatives[index] && Array.isArray(parsed.alternatives[index].scores)
          ? parsed.alternatives[index].scores[column]
          : "";
        scores[alternative.id][criterion.id] = oldValue === null || oldValue === undefined ? "" : String(oldValue);
      });
    });
    return {
      criteria,
      alternatives,
      scores,
      lastResult: null,
      requireWeight100: typeof parsed.requireWeight100 === "boolean" ? parsed.requireWeight100 : true,
      bayesianSmoothing: defaultBayesianSmoothing()
    };
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.criteria) && Array.isArray(parsed.alternatives) && parsed.scores && typeof parsed.scores === "object") {
          return {
            criteria: parsed.criteria,
            alternatives: parsed.alternatives,
            scores: parsed.scores,
            lastResult: parsed.lastResult || null,
            requireWeight100: typeof parsed.requireWeight100 === "boolean" ? parsed.requireWeight100 : true,
            bayesianSmoothing: normalizeBayesianSmoothing(parsed.bayesianSmoothing)
          };
        }
      }
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) {
        const migrated = migrateLegacy(JSON.parse(legacy));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
    } catch (_) {
      localStorage.removeItem(STORAGE_KEY);
    }
    return makeDefaultState();
  }

  let state = loadState();
  let pieChart = null;
  let rankingChart = null;
  let selectedPieId = null;
  let hoveredPieId = null;
  let selectedRankingId = null;
  let calculationBusy = false;

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) { /* Browser storage may be unavailable. */ }
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function currentPath() {
    return location.pathname === "/" ? "/" : location.pathname.replace(/\/+$/, "");
  }

  function makeLink(href, label, className = "") {
    return '<a href="' + href + '" data-link class="' + className + '">' + label + "</a>";
  }

  function heading(eyebrow, title, description, action = "") {
    return '<div class="page-heading"><div><p class="eyebrow">' + eyebrow + '</p><h1>' + title + '</h1><p class="page-description">' + description + '</p></div>' +
      (action ? '<div class="heading-action">' + action + "</div>" : "") + "</div>";
  }

  function pageAction(text, href, note, dark = false) {
    return '<div class="page-actions page-actions-end">' +
      makeLink(href, text + ' <span aria-hidden="true">→</span>', "button " + (dark ? "button-dark" : "button-outline")) +
      "</div>";
  }

  function fieldInput(kind, id, field, value, placeholder, extraClass = "") {
    return '<input class="field-input ' + escapeHtml(extraClass) + '" data-kind="' + kind + '" data-id="' + escapeHtml(id) + '" data-field="' + field + '" value="' + escapeHtml(value) + '" placeholder="' + escapeHtml(placeholder) + '">';
  }

  function totalWeight() {
    return state.criteria.reduce((sum, criterion) => sum + (Number.isFinite(Number(criterion.weight)) ? Number(criterion.weight) : 0), 0);
  }

  function scoreValue(alternativeId, criterionId) {
    const raw = state.scores[alternativeId] && state.scores[alternativeId][criterionId];
    if (raw === null || raw === undefined || String(raw).trim() === "") return null;
    const value = Number(raw);
    const scaled = value * 1000;
    return Number.isFinite(value) && value >= 1 && value <= 5 &&
      Math.abs(scaled - Math.round(scaled)) < 1e-7 ? value : null;
  }

  function filledScoreCount() {
    return state.alternatives.reduce((count, alternative) => count + state.criteria.filter(criterion => scoreValue(alternative.id, criterion.id) !== null).length, 0);
  }

  function calculationValidation() {
    const total = totalWeight();
    const validWeights = state.criteria.length > 0 &&
      state.criteria.every(criterion => Number.isFinite(Number(criterion.weight)) && Number(criterion.weight) >= 0) &&
      total > 0 && (!state.requireWeight100 || Math.abs(total - 100) < 0.000001);
    const missingNames = state.criteria.some(criterion => !String(criterion.name || "").trim()) ||
      state.alternatives.some(alternative => !String(alternative.name || "").trim());
    const missingScores = state.alternatives.some(alternative =>
      state.criteria.some(criterion => scoreValue(alternative.id, criterion.id) === null));
    const smoothing = state.bayesianSmoothing;
    const priorStrength = Number(smoothing.priorStrength);
    const validPriorStrength = Number.isSafeInteger(priorStrength) && priorStrength >= 1 && priorStrength <= 1000000;
    const validRespondentCounts = state.alternatives.every(alternative => {
      const rawCount = smoothing.respondentCounts[alternative.id];
      const count = Number(rawCount);
      return rawCount !== undefined && rawCount !== null && String(rawCount).trim() !== "" &&
        Number.isSafeInteger(count) && count >= 1 && count <= 1000000000;
    });
    const smoothingValid = !smoothing.enabled || (validPriorStrength && validRespondentCounts);
    return {
      valid: state.criteria.length > 0 && state.alternatives.length > 0 && validWeights && !missingNames && !missingScores && smoothingValid,
      validWeights,
      missingNames,
      missingScores,
      smoothingValid,
      total,
      filled: filledScoreCount(),
      totalCells: state.criteria.length * state.alternatives.length
    };
  }

  function shell(content) {
    const path = currentPath();
    const active = navigation.find(item => item.href === path);
    const nav = navigation.map(item => {
      const selected = item.href === path;
      return '<a href="' + item.href + '" data-link class="nav-link' + (selected ? " active" : "") + '">' +
        '<span class="nav-number">' + item.number + '</span><span>' + item.label + '</span>' +
        (selected ? '<span class="active-indicator"></span>' : "") + "</a>";
    }).join("");
    root.innerHTML = '<div class="app-frame"><aside class="sidebar">' +
      '<a href="/" data-link class="brand-lockup"><span class="brand-text"><strong>Decision Maker</strong><small>Simple Additive Weighting</small></span></a>' +
      '<div class="nav-label">WORKSPACE</div><nav class="side-nav" aria-label="Navigasi utama">' + nav + "</nav>" +
      '</aside>' +
      '<main class="main-area"><header class="topbar"><div class="breadcrumb">SPK <span>/</span> ' + (active ? active.label : "Workspace") + '</div>' +
      '<button class="button button-quiet button-small" data-action="reset">Reset workspace</button></header>' +
      '<div class="main-content">' + content + '</div><footer class="site-footer"><span>Simple Additive Weighting Decision Maker</span></footer></main></div>';
  }

  function dashboardPage() {
    const filled = filledScoreCount();
    const total = state.alternatives.length * state.criteria.length;
    const progress = total ? Math.round(filled / total * 100) : 0;
    const resultAvailable = state.lastResult && state.lastResult.results && state.lastResult.results.length;
    return heading("DECISION SUPPORT SYSTEM", "Dashboard", "Kelola data keputusan dan jalankan perhitungan Simple Additive Weighting dalam satu workspace.") +
      '<section class="hero-panel"><div class="hero-copy"><p class="hero-kicker">METODE PENGAMBILAN KEPUTUSAN</p><h2>Ubah data menjadi keputusan yang terukur.</h2><p>Susun alternatif, tentukan kriteria, atur bobot, dan bandingkan hasilnya secara transparan.</p>' +
      makeLink("/alternatives", 'Mulai kelola data <span aria-hidden="true">→</span>', "button button-light") +
      '</div><div class="hero-formula"><span class="formula-label">PREFERENCE VALUE</span><strong>V<sub>i</sub> = Σ(w<sub>j</sub> × r<sub>ij</sub>)</strong><span class="formula-caption">Normalisasi × bobot, dijumlahkan untuk setiap alternatif.</span></div></section>' +
      '<div class="stats-grid">' +
      '<div class="stat-card"><span class="stat-label">Alternatif</span><strong>' + state.alternatives.length + '</strong><span class="stat-foot">Pilihan yang dibandingkan</span></div>' +
      '<div class="stat-card"><span class="stat-label">Kriteria</span><strong>' + state.criteria.length + '</strong><span class="stat-foot">Atribut penilaian</span></div>' +
      '<div class="stat-card"><span class="stat-label">Data penilaian</span><strong>' + filled + "/" + total + '</strong><span class="stat-foot">' + progress + '% matriks terisi</span></div>' +
      '<div class="stat-card"><span class="stat-label">Status hasil</span><strong class="stat-word">' + (resultAvailable ? "Tersedia" : "Belum ada") + '</strong><span class="stat-foot">Perhitungan terakhir</span></div></div>' +
      '<section class="section-block"><div class="section-heading"><p class="eyebrow">WORKFLOW</p><h2>Langkah pengambilan keputusan</h2></div><div class="workflow-grid">' +
      [
        ["01", "Alternatif", "Tambahkan dan kelola pilihan yang akan dibandingkan.", "/alternatives", "Kelola alternatif"],
        ["02", "Kriteria dan bobot", "Tentukan atribut, jenis benefit atau cost, serta tingkat kepentingan.", "/criteria", "Atur kriteria"],
        ["03", "Penilaian", "Masukkan nilai setiap alternatif untuk seluruh kriteria.", "/assessments", "Isi penilaian"],
        ["04", "Perhitungan dan hasil", "Normalisasi matriks, hitung preferensi, lalu lihat peringkat.", "/calculation", "Jalankan SAW"]
      ].map(step => '<a href="' + step[3] + '" data-link class="workflow-card"><span class="workflow-number">' + step[0] +
        '</span><h3>' + step[1] + '</h3><p>' + step[2] + '</p><span class="text-link">' + step[4] + ' <span aria-hidden="true">→</span></span></a>').join("") +
      '</div></section>' +
      (resultAvailable ? '<section class="result-preview"><div><p class="eyebrow">HASIL TERAKHIR</p><h2>' + escapeHtml(state.lastResult.results[0].alternative_name) +
        '</h2><p>Alternatif dengan nilai preferensi tertinggi pada perhitungan terakhir.</p></div><div class="preview-score"><strong>' +
        Number(state.lastResult.results[0].final_score).toFixed(4) + '</strong><span>Nilai preferensi</span></div>' +
        makeLink("/results", "Lihat hasil", "button button-light") + "</section>" : "");
  }

  function alternativesPage() {
    const rows = state.alternatives.map((alternative, index) =>
      '<tr><td>' + fieldInput("alternative", alternative.id, "code", alternative.code || "A" + (index + 1), "Kode", "code-input") +
      '</td><td>' + fieldInput("alternative", alternative.id, "name", alternative.name, "Nama alternatif") +
      '</td><td>' + fieldInput("alternative", alternative.id, "ecosystem", alternative.ecosystem, "Bahasa atau ekosistem") +
      '</td><td><button class="button button-danger button-small" data-action="remove-alternative" data-id="' + escapeHtml(alternative.id) + '">Hapus</button></td></tr>'
    ).join("");
    const table = state.alternatives.length ? '<div class="table-scroll"><table class="data-table"><thead><tr><th class="col-code">Kode</th><th>Nama alternatif</th><th>Bahasa / ekosistem</th><th class="col-action">Aksi</th></tr></thead><tbody>' + rows + "</tbody></table></div>" :
      '<div class="empty-state"><h3>Belum ada alternatif</h3><p>Tambahkan alternatif untuk mulai menyusun perbandingan.</p><button class="button button-dark" data-action="add-alternative">Tambah alternatif</button></div>';
    return heading("DATA MASTER / 01", "Alternatif", "Kelola pilihan yang akan dievaluasi. Nama, kode, dan ekosistem setiap alternatif dapat diubah.",
      '<button class="button button-dark" data-action="add-alternative">+ Tambah alternatif</button>') +
      '<section class="surface-card"><div class="card-heading"><div><h2>Daftar alternatif</h2><p>' + state.alternatives.length + ' alternatif terdaftar</p></div><span class="subtle-tag">DATA MASTER</span></div>' + table + "</section>" +
      pageAction("Lanjut ke kriteria <span aria-hidden=\"true\">→</span>", "/criteria");
  }

  function criteriaPage() {
    const rows = state.criteria.map((criterion, index) =>
      '<tr><td><span class="code-chip">C' + (index + 1) + '</span></td><td>' + fieldInput("criterion", criterion.id, "name", criterion.name, "Nama kriteria") +
      '</td><td>' + fieldInput("criterion", criterion.id, "description", criterion.description, "Deskripsi singkat") +
      '</td><td><select class="field-select" data-kind="criterion-type" data-id="' + escapeHtml(criterion.id) + '"><option value="benefit" ' + (criterion.type === "benefit" ? "selected" : "") +
      '>Benefit</option><option value="cost" ' + (criterion.type === "cost" ? "selected" : "") + '>Cost</option></select></td><td><button class="button button-danger button-small" data-action="remove-criterion" data-id="' +
      escapeHtml(criterion.id) + '">Hapus</button></td></tr>'
    ).join("");
    const table = state.criteria.length ? '<div class="table-scroll"><table class="data-table criteria-table"><thead><tr><th class="col-code">Kode</th><th>Nama kriteria</th><th>Deskripsi</th><th class="col-type">Jenis</th><th class="col-action">Aksi</th></tr></thead><tbody>' + rows + "</tbody></table></div>" :
      '<div class="empty-state"><h3>Belum ada kriteria</h3><p>Tambahkan kriteria yang akan digunakan dalam penilaian.</p><button class="button button-dark" data-action="add-criterion">Tambah kriteria</button></div>';
    return heading("DATA MASTER / 02", "Kriteria", "Tentukan atribut penilaian dan arah setiap kriteria. Benefit mengutamakan nilai tinggi, sedangkan cost mengutamakan nilai rendah.",
      '<button class="button button-dark" data-action="add-criterion">+ Tambah kriteria</button>') +
      '<section class="surface-card"><div class="card-heading"><div><h2>Daftar kriteria</h2><p>' + state.criteria.length + ' kriteria digunakan dalam matriks keputusan</p></div><span class="subtle-tag">ATRIBUT PENILAIAN</span></div>' + table + "</section>" +
      '<div class="info-grid"><div class="info-card"><span class="type-badge benefit">BENEFIT</span><h3>Nilai lebih tinggi lebih baik</h3><p>Normalisasi menggunakan nilai alternatif dibagi nilai maksimum pada kriteria.</p></div>' +
      '<div class="info-card"><span class="type-badge cost">COST</span><h3>Nilai lebih rendah lebih baik</h3><p>Normalisasi menggunakan nilai minimum pada kriteria dibagi nilai alternatif.</p></div></div>' +
      pageAction("Atur bobot <span aria-hidden=\"true\">→</span>", "/weights");
  }

  function pieMarkup(chartId, items, centerId, readoutId, legendId) {
    const total = items.reduce((sum, item) => sum + Number(item.weight || 0), 0);
    const valid = items.length > 0 && total > 0 && items.every(item => Number.isFinite(Number(item.weight)) && Number(item.weight) >= 0);
    if (!valid) {
      const message = items.some(item => !Number.isFinite(Number(item.weight)) || Number(item.weight) < 0)
        ? "Periksa bobot yang bernilai negatif atau tidak valid."
        : "Masukkan bobot lebih dari nol untuk melihat diagram.";
      return '<div class="weight-chart-layout"><div class="pie-chart-wrap"><div class="pie-empty"><strong>Belum ada distribusi</strong><span>' + message + '</span></div></div>' +
        '<div class="pie-details"><div class="pie-readout"><span>Total bobot</span><strong>0.00%</strong><small>Distribusi akan muncul setelah bobot diisi</small></div>' +
        '<div class="pie-legend">' + items.map((item, index) => legendMarkup(item, index, 0, false, chartId)).join("") + "</div></div></div>";
    }
    return '<div class="weight-chart-layout"><div class="pie-chart-wrap"><canvas id="' + chartId + '" aria-label="Diagram donat distribusi bobot" role="img"></canvas>' +
      '<div class="pie-center" id="' + centerId + '"><span>Total bobot</span><strong>100.00%</strong><small>' + total.toLocaleString("id-ID", { maximumFractionDigits: 4 }) + " poin</small></div></div>" +
      '<div class="pie-details"><div class="pie-readout" id="' + readoutId + '"><span>Total bobot</span><strong>100.00%</strong><small>' + total.toLocaleString("id-ID", { maximumFractionDigits: 4 }) + " poin bobot</small></div>" +
      '<div class="pie-legend" id="' + legendId + '">' + items.map((item, index) => legendMarkup(item, index, item.weight / total * 100, false, chartId)).join("") + "</div></div></div>";
  }

  function legendMarkup(item, index, percentage, active, chartId) {
    return '<button class="pie-legend-item' + (active ? " is-active" : "") + '" data-action="pie-select" data-id="' + escapeHtml(item.id) + '" data-chart="' + chartId + '" data-index="' + index + '">' +
      '<span class="pie-legend-dot" style="background:' + COLORS[index % COLORS.length] + '"></span><span class="pie-legend-label"><strong>' + escapeHtml(item.label) +
      '</strong><small>C' + (index + 1) + '</small></span><strong class="pie-legend-value">' + Number(percentage).toFixed(2) + "%</strong></button>";
  }

  function weightsPage() {
    const total = totalWeight();
    const valid = total > 0 && state.criteria.every(criterion => Number.isFinite(Number(criterion.weight)) && Number(criterion.weight) >= 0);
    const rows = state.criteria.map((criterion, index) => {
      const ratio = total > 0 ? Number(criterion.weight) / total * 100 : 0;
      return '<div class="weight-row"><div class="weight-title"><span class="code-chip">C' + (index + 1) + '</span><div><strong>' + escapeHtml(criterion.name || "Kriteria " + (index + 1)) +
        '</strong><small>' + (criterion.type === "benefit" ? "Benefit" : "Cost") + '</small></div></div>' +
        '<div class="weight-input-wrap"><input class="field-input weight-input" type="number" min="0" step="any" data-kind="weight" data-id="' + escapeHtml(criterion.id) +
        '" value="' + escapeHtml(criterion.weight) + '" aria-label="Bobot ' + escapeHtml(criterion.name) + '"><span>Bobot</span></div>' +
        '<div class="weight-share"><div class="weight-track"><span data-weight-bar="' + escapeHtml(criterion.id) + '" style="width:' + Math.max(0, Math.min(ratio, 100)) + '%"></span></div>' +
        '<strong data-weight-ratio="' + escapeHtml(criterion.id) + '">' + ratio.toFixed(2) + '%</strong></div></div>';
    }).join("");
    const criteriaItems = state.criteria.map(criterion => ({ id: criterion.id, label: criterion.name || "Kriteria tanpa nama", weight: Number(criterion.weight) }));
    return heading("MODEL KEPUTUSAN / 03", "Bobot kriteria", "Atur tingkat kepentingan setiap kriteria. Bobot akan dinormalisasi otomatis saat perhitungan SAW dijalankan.") +
      '<section class="surface-card"><div class="card-heading"><div><h2>Distribusi bobot</h2><p>Bobot relatif untuk setiap kriteria</p></div><span class="subtle-tag">WEIGHT CONFIGURATION</span></div>' +
      (state.criteria.length ? '<div class="weight-list">' + rows + '</div>' : '<div class="empty-state"><h3>Belum ada kriteria</h3><p>Tambahkan kriteria sebelum mengatur bobot.</p>' + makeLink("/criteria", "Kelola kriteria", "button button-dark") + "</div>") +
      '<label class="weight-policy"><input type="checkbox" data-kind="require-weight-100" ' + (state.requireWeight100 ? "checked" : "") + '><span>Wajibkan total bobot input = 100 sebelum perhitungan</span></label>' +
      '<div class="weight-total"><div><span>Total bobot input</span><strong id="weight-total-input">' + total.toLocaleString("id-ID", { maximumFractionDigits: 4 }) +
      '</strong></div><div><span>Jumlah bobot normalisasi</span><strong id="weight-total-normalized" class="' + (valid ? "text-success" : "text-danger") + '">' +
      (valid ? "100.00%" : "Belum valid") + '</strong></div></div></section>' +
      '<section class="surface-card chart-surface"><div class="card-heading"><div><h2>Visualisasi persentase bobot</h2><p>Distribusi setiap kriteria dari total bobot, diperbarui langsung saat nilai berubah.</p></div><span class="subtle-tag">LIVE DISTRIBUTION</span></div>' +
      pieMarkup("weight-chart", criteriaItems, "weight-center", "weight-readout", "weight-legend") + "</section>" +
      '<div class="formula-card"><div><p class="eyebrow">NORMALISASI BOBOT</p><h3>wj = bobot kriteria / total seluruh bobot</h3><p>Bobot akan diubah menjadi proporsi dengan total 1. Matikan validasi total 100 untuk menggunakan skala bobot relatif lainnya.</p></div></div>' +
      pageAction("Lanjut ke penilaian <span aria-hidden=\"true\">→</span>", "/assessments");
  }

  function bayesianSmoothingPanel() {
    const config = state.bayesianSmoothing;
    const respondentRows = state.alternatives.map(alternative =>
      '<tr><td><strong>' + escapeHtml(alternative.name || alternative.code) + '</strong><small>' + escapeHtml(alternative.code) + '</small></td>' +
      '<td><input class="field-input bayesian-number" type="number" min="1" max="1000000000" step="1" data-kind="bayesian-respondent-count" data-alt="' +
      escapeHtml(alternative.id) + '" value="' + escapeHtml(config.respondentCounts[alternative.id] ?? "") +
      '" placeholder="Jumlah responden" aria-label="Jumlah responden untuk ' + escapeHtml(alternative.name || alternative.code) + '"></td></tr>'
    ).join("");

    const settings = config.enabled
      ? '<div class="bayesian-settings"><p class="muted-text">Masukkan jumlah responden yang menjadi dasar nilai setiap framework. Nilai dengan sampel kecil akan lebih ditarik ke rata-rata global per kriteria.</p>' +
        '<div class="bayesian-input-grid"><label class="bayesian-field"><span>Kekuatan prior (m)</span><input class="field-input" type="number" min="1" max="1000000" step="1" data-kind="bayesian-prior-strength" value="' +
        escapeHtml(config.priorStrength) + '"><small>Jumlah pseudo-responden untuk rata-rata global. Nilai awal: 5.</small></label></div>' +
        '<div class="table-scroll"><table class="data-table bayesian-table"><thead><tr><th>Alternatif / framework</th><th>Jumlah responden</th></tr></thead><tbody>' +
        (respondentRows || '<tr><td colspan="2">Tambahkan alternatif untuk mengisi jumlah responden.</td></tr>') + '</tbody></table></div>' +
        '<p class="muted-text bayesian-note">Rata-rata global dihitung per kriteria dengan mempertimbangkan jumlah responden. Jumlah responden harus bilangan bulat minimal 1.</p></div>'
      : '<p class="muted-text bayesian-off-note">Fitur ini tidak memengaruhi penilaian atau hasil SAW selama belum diaktifkan.</p>';

    return '<section class="surface-card bayesian-card"><div class="card-heading"><div><h2>Bayesian smoothing</h2><p>Penyesuaian opsional untuk mengurangi pengaruh sampel penilaian yang terlalu kecil.</p></div><span class="subtle-tag">OPTIONAL METHOD</span></div>' +
      '<label class="weight-policy bayesian-toggle"><input type="checkbox" data-kind="bayesian-enabled" ' + (config.enabled ? "checked" : "") +
      '><span>Aktifkan Bayesian smoothing</span></label>' + settings + '</section>';
  }

  function assessmentsPage() {
    const total = state.alternatives.length * state.criteria.length;
    const filled = filledScoreCount();
    const headers = state.criteria.map((criterion, index) => '<th><span>C' + (index + 1) + '</span><small>' + escapeHtml(criterion.name || "Kriteria " + (index + 1)) +
      '</small><em>' + (criterion.type === "benefit" ? "Benefit" : "Cost") + "</em></th>").join("");
    const rows = state.alternatives.map(alternative => '<tr><td class="matrix-alternative"><strong>' + escapeHtml(alternative.name || alternative.code) +
      '</strong><small>' + escapeHtml(alternative.code) + (alternative.ecosystem ? " · " + escapeHtml(alternative.ecosystem) : "") + "</small></td>" +
      state.criteria.map(criterion => '<td><input class="field-input score-input" type="number" min="1" max="5" step="0.001" data-kind="score" data-alt="' + escapeHtml(alternative.id) +
        '" data-criterion="' + escapeHtml(criterion.id) + '" value="' + escapeHtml(state.scores[alternative.id] && state.scores[alternative.id][criterion.id] || "") +
        '" placeholder="Nilai" aria-label="' + escapeHtml(alternative.name + ", " + criterion.name) + '"></td>').join("") + "</tr>").join("");
    const dataContent = state.alternatives.length && state.criteria.length ?
      '<div class="table-scroll matrix-scroll"><table class="data-table matrix-table"><thead><tr><th class="matrix-name">Alternatif</th>' + headers + "</tr></thead><tbody>" + rows + "</tbody></table></div>" :
      '<div class="empty-state"><h3>Data belum lengkap</h3><p>Tambahkan minimal satu alternatif dan satu kriteria sebelum mengisi penilaian.</p>' + makeLink("/alternatives", "Kelola data", "button button-dark") + "</div>";
    return heading("DATA PENILAIAN / 04", "Penilaian alternatif", "Masukkan nilai setiap alternatif berdasarkan seluruh kriteria menggunakan skala 1 sampai 5, maksimal 3 angka di belakang koma.") +
      '<section class="surface-card"><div class="card-heading"><div><h2>Matriks keputusan</h2><p>Isi setiap sel dengan nilai yang sudah ditetapkan</p></div><span class="progress-count" id="score-count">' + filled + " / " + total + " terisi</span></div>" +
      dataContent + '<div class="matrix-footer"><div class="progress-track"><span id="score-progress" style="width:' + (total ? filled / total * 100 : 0) + '%"></span></div><span id="score-progress-label">' +
      (total ? Math.round(filled / total * 100) : 0) + "% lengkap</span></div></section>" +
      bayesianSmoothingPanel() +
      pageAction("Ke perhitungan SAW <span aria-hidden=\"true\">→</span>", "/calculation", true);
  }

  function validationItem(label, valid, detail) {
    return '<div class="validation-item"><span class="validation-icon ' + (valid ? "valid" : "invalid") + '">' + (valid ? "OK" : "!") +
      '</span><div><strong>' + label + '</strong><small>' + detail + '</small></div><span class="validation-state ' + (valid ? "text-success" : "text-danger") + '">' +
      (valid ? "Valid" : "Periksa") + "</span></div>";
  }

  function matrixTable(title, subtitle, rows, criteria) {
    const headers = criteria.map((criterion, index) => '<th><span>C' + (index + 1) + '</span><small>' + escapeHtml(criterion.name) + "</small></th>").join("");
    const body = rows.map(row => '<tr><td><strong>' + escapeHtml(row.name) + "</strong></td>" +
      row.values.map(value => '<td class="numeric-cell">' + Number(value).toFixed(6) + "</td>").join("") + "</tr>").join("");
    return '<section class="surface-card"><div class="card-heading"><div><h2>' + title + '</h2><p>' + subtitle +
      '</p></div></div><div class="table-scroll matrix-scroll"><table class="data-table"><thead><tr><th>Alternatif</th>' + headers +
      "</tr></thead><tbody>" + body + "</tbody></table></div></section>";
  }

  function calculationPage() {
    const check = calculationValidation();
    const namesValid = !check.missingNames && state.criteria.length > 0 && state.alternatives.length > 0;
    const matrixReady = !check.missingScores && check.totalCells > 0;
    const weightDetail = "Total input: " + check.total.toLocaleString("id-ID", { maximumFractionDigits: 4 }) + (state.requireWeight100 ? " / 100" : "");
    const matrixHeaders = state.criteria.map((criterion, index) => '<th><span>C' + (index + 1) + '</span><small>' + escapeHtml(criterion.name) + "</small></th>").join("");
    const matrixRows = state.alternatives.map(alternative => '<tr><td class="matrix-alternative"><strong>' + escapeHtml(alternative.name) + '</strong><small>' + escapeHtml(alternative.code) +
      "</small></td>" + state.criteria.map(criterion => '<td class="numeric-cell">' + (state.scores[alternative.id] && state.scores[alternative.id][criterion.id] ? escapeHtml(state.scores[alternative.id][criterion.id]) : "-") +
      "</td>").join("") + "</tr>").join("");
    return heading("PROSES SAW / 05", "Perhitungan SAW", "Tinjau kelengkapan data, bentuk matriks keputusan, lalu jalankan proses normalisasi dan perhitungan nilai preferensi.") +
      '<div class="calculation-layout"><section class="surface-card calculation-card"><div class="card-heading"><div><h2>Validasi data</h2><p>Persyaratan sebelum perhitungan dijalankan</p></div><span class="subtle-tag">PRE-CALCULATION</span></div>' +
      '<div class="validation-list">' +
      validationItem("Minimal satu alternatif", state.alternatives.length > 0, state.alternatives.length + " alternatif") +
      validationItem("Minimal satu kriteria", state.criteria.length > 0, state.criteria.length + " kriteria") +
      validationItem("Nama data terisi", namesValid, check.missingNames ? "Ada nama yang belum diisi" : "Nama alternatif dan kriteria tersedia") +
      validationItem("Total bobot lebih dari nol", check.validWeights, weightDetail) +
      validationItem("Seluruh nilai berada pada skala 1 sampai 5 (maks. 3 desimal)", matrixReady, check.filled + " / " + check.totalCells + " nilai valid") +
      (state.bayesianSmoothing.enabled ? validationItem("Konfigurasi Bayesian smoothing", check.smoothingValid,
        check.smoothingValid ? "Kekuatan prior dan jumlah responden sudah valid" : "Isi kekuatan prior dan jumlah responden setiap alternatif") : "") +
      '</div><div id="calculation-error"></div><button class="button button-dark button-wide" data-action="calculate" ' + (!check.valid || calculationBusy ? "disabled" : "") + '>' +
      (calculationBusy ? "Menghitung..." : "Jalankan perhitungan SAW") + "</button>" +

      '</section><section class="surface-card formula-section"><div class="card-heading"><div><h2>Rumus yang digunakan</h2><p>Normalisasi sesuai jenis kriteria</p></div></div>' +
      (state.bayesianSmoothing.enabled ? '<div class="formula-row"><span class="formula-symbol">Bayesian</span><strong>x* = (n × x + m × μ) / (n + m)</strong></div>' : "") +
      '<div class="formula-row"><span class="formula-symbol">Benefit</span><strong>rᵢⱼ = xᵢⱼ / max(xⱼ)</strong></div>' +
      '<div class="formula-row"><span class="formula-symbol">Cost</span><strong>rᵢⱼ = min(xⱼ) / xᵢⱼ</strong></div>' +
      '<div class="formula-row formula-final"><span class="formula-symbol">Preferensi</span><strong>Vᵢ = Σ(wⱼ × rᵢⱼ)</strong></div>' +
      '<p class="formula-explanation">Bobot dinormalisasi terlebih dahulu sehingga jumlah seluruh bobot menjadi 1. Alternatif diurutkan berdasarkan nilai preferensi dari terbesar ke terkecil.</p></section></div>' +
      '<section class="surface-card decision-matrix-preview"><div class="card-heading"><div><h2>Matriks keputusan (X)</h2><p>Nilai awal berdasarkan alternatif dan kriteria</p></div>' +
      makeLink("/assessments", 'Ubah penilaian <span aria-hidden="true">→</span>', "text-link") + "</div>" +
      (state.criteria.length && state.alternatives.length ? '<div class="table-scroll matrix-scroll"><table class="data-table matrix-table"><thead><tr><th class="matrix-name">Alternatif</th>' + matrixHeaders +
        "</tr></thead><tbody>" + matrixRows + "</tbody></table></div>" : '<div class="empty-inline">Tambahkan alternatif dan kriteria sebelum membentuk matriks.</div>') + "</section>";
  }

  function bayesianResultsMarkup(smoothing) {
    if (!smoothing) return "";
    const priorRows = smoothing.prior_means.map(item =>
      '<tr><td><strong>' + escapeHtml(item.name) + '</strong></td><td class="numeric-cell">' + Number(item.prior_mean).toFixed(6) + '</td></tr>'
    ).join("");
    return '<section class="surface-card bayesian-result-card"><div class="card-heading"><div><h2>Bayesian smoothing diterapkan</h2><p>Prior global per kriteria dan penyesuaian nilai sebelum normalisasi SAW.</p></div><span class="subtle-tag">PRIOR STRENGTH: ' +
      escapeHtml(smoothing.prior_strength) + '</span></div><p class="muted-text">Nilai dengan jumlah responden lebih kecil lebih dekat ke rata-rata global. Nilai asli tetap tersedia pada matriks keputusan (X).</p>' +
      '<div class="table-scroll"><table class="data-table"><thead><tr><th>Kriteria</th><th>Rata-rata prior (μ)</th></tr></thead><tbody>' + priorRows + '</tbody></table></div></section>' +
      matrixTable("Matriks setelah Bayesian smoothing", "Nilai yang telah disesuaikan dan digunakan untuk normalisasi SAW.", smoothing.smoothed_matrix, state.criteria);
  }

  function resultsPage() {
    if (!state.lastResult || !Array.isArray(state.lastResult.results) || !state.lastResult.results.length) {
      return heading("OUTPUT KEPUTUSAN / 06", "Hasil perangkingan", "Peringkat alternatif berdasarkan nilai preferensi yang dihitung dari bobot dan matriks penilaian.") +
        '<section class="surface-card empty-result"><div class="empty-icon">Σ</div><h2>Belum ada hasil perhitungan</h2><p>Lengkapi alternatif, kriteria, bobot, dan penilaian sebelum menjalankan metode SAW.</p>' +
        makeLink("/calculation", "Buka perhitungan SAW", "button button-dark") + "</section>";
    }
    const result = state.lastResult;
    const top = result.results[0];
    const rankingRows = result.results.map(item => {
      const share = top.final_score > 0 ? item.final_score / top.final_score * 100 : 0;
      return '<tr><td><span class="rank-number ' + (item.rank === 1 ? "rank-first" : "") + '">' + String(item.rank).padStart(2, "0") + '</span></td><td><strong>' +
        escapeHtml(item.alternative_name) + '</strong></td><td class="numeric-cell strong-number">' + Number(item.final_score).toFixed(6) + '</td><td><div class="rank-bar-cell"><span class="rank-bar"><i style="width:' +
        Math.max(0, Math.min(share, 100)) + '%"></i></span><small>' + share.toFixed(2) + "%</small></div></td></tr>";
    }).join("");
    const rankingItems = result.results.map(item => ({ id: item.alternative_id, name: item.alternative_name, rank: item.rank, score: item.final_score }));
    const weightItems = result.normalized_weights.map(item => ({ id: item.criterion_id, label: item.name, weight: item.normalized_weight }));
    return heading("OUTPUT KEPUTUSAN / 06", "Hasil perangkingan", "Peringkat alternatif berdasarkan nilai preferensi yang dihitung dari bobot dan matriks penilaian.",
      '<button class="button button-dark" data-action="export-csv">Ekspor CSV</button>') +
      '<section class="winner-panel"><div class="winner-left"><p class="eyebrow">REKOMENDASI UTAMA</p><h2>' + escapeHtml(top.alternative_name) +
      '</h2><p>Alternatif dengan nilai preferensi tertinggi pada data saat ini.</p></div><div class="winner-value"><strong>' +
      Number(top.final_score).toFixed(6) + '</strong><span>Nilai preferensi</span></div></section>' +
      '<section class="surface-card chart-surface"><div class="card-heading"><div><h2>Grafik nilai preferensi</h2><p>Perbandingan skor setiap alternatif pada hasil perhitungan SAW.</p></div><span class="subtle-tag">RANKING CHART</span></div>' +
      '<div class="ranking-chart-layout"><div class="ranking-chart" id="ranking-chart-wrap" style="height:' + Math.max(270, rankingItems.length * 48) + 'px"><canvas id="ranking-chart" aria-label="Grafik perbandingan nilai preferensi" role="img"></canvas></div>' +
      '<div class="ranking-chart-readout" id="ranking-readout"><span>PERINGKAT ' + top.rank + '</span><strong>' + escapeHtml(top.alternative_name) + '</strong><b>' +
      Number(top.final_score).toFixed(6) + '</b><small>100.00% dari skor tertinggi</small></div></div></section>' +
      '<section class="surface-card"><div class="card-heading"><div><h2>Peringkat alternatif</h2><p>Urutan dari nilai preferensi tertinggi</p></div><span class="subtle-tag">RANKING</span></div>' +
      '<div class="table-scroll"><table class="data-table ranking-table"><thead><tr><th>Peringkat</th><th>Alternatif</th><th>Nilai preferensi</th><th>Proporsi skor</th></tr></thead><tbody>' + rankingRows + "</tbody></table></div></section>" +
      '<section class="surface-card chart-surface"><div class="card-heading"><div><h2>Bobot normalisasi</h2><p>Visualisasi proporsi setiap kriteria setelah bobot dinormalisasi terhadap jumlah bobot input.</p></div><span class="subtle-tag">WEIGHT DISTRIBUTION</span></div>' +
      pieMarkup("result-weight-chart", weightItems, "result-weight-center", "result-weight-readout", "result-weight-legend") + "</section>" +
      matrixTable("Matriks keputusan (X)", "Nilai awal setiap alternatif", result.decision_matrix, state.criteria) +
      bayesianResultsMarkup(result.bayesian_smoothing) +
      matrixTable("Matriks normalisasi (R)", "Hasil normalisasi berdasarkan benefit dan cost", result.normalization_matrix, state.criteria) +
      matrixTable("Matriks terbobot", "Nilai normalisasi dikalikan bobot normalisasi", result.weighted_matrix, state.criteria) +
      '<div class="page-actions">' + makeLink("/assessments", "Ubah penilaian", "button button-outline") + makeLink("/calculation", "Hitung ulang", "button button-dark") + "</div>";
  }

  function renderPieChart(items, chartId, centerId, readoutId, legendId) {
    const canvas = document.getElementById(chartId);
    const legend = document.getElementById(legendId);
    const center = document.getElementById(centerId);
    const readout = document.getElementById(readoutId);
    const total = items.reduce((sum, item) => sum + Number(item.weight || 0), 0);
    if (!canvas || !legend || !center || !readout || !items.length || total <= 0) return;

    if (pieChart) { pieChart.destroy(); pieChart = null; }
    const chartData = items.map((item, index) => ({ ...item, color: COLORS[index % COLORS.length] }));
    selectedPieId = null;
    hoveredPieId = null;

    function showPieItem(id) {
      const active = chartData.find(item => item.id === id) || null;
      const percent = active ? active.weight / total * 100 : 100;
      const label = active ? active.label : "Total bobot";
      const value = active ? Number(active.weight).toLocaleString("id-ID", { maximumFractionDigits: 4 }) : total.toLocaleString("id-ID", { maximumFractionDigits: 4 });
      const percentage = active ? percent.toFixed(2) + "%" : "100.00%";
      center.innerHTML = "<span>" + escapeHtml(label) + "</span><strong>" + percentage + "</strong><small>" + value + (active ? " poin" : " poin") + "</small>";
      readout.innerHTML = "<span>" + escapeHtml(label) + "</span><strong>" + percentage + "</strong><small>" +
        (active ? "Nilai bobot: " + value : value + " poin bobot") + "</small>";
      legend.querySelectorAll(".pie-legend-item").forEach(button => {
        button.classList.toggle("is-active", !!active && button.dataset.id === active.id);
      });
    }

    legend.innerHTML = chartData.map((item, index) => legendMarkup(item, index, item.weight / total * 100, false, chartId)).join("");
    legend.querySelectorAll(".pie-legend-item").forEach(button => {
      const item = chartData[Number(button.dataset.index)];
      button.addEventListener("mouseenter", () => {
        hoveredPieId = item.id;
        showPieItem(item.id);
        if (pieChart) {
          pieChart.setActiveElements([{ datasetIndex: 0, index: Number(button.dataset.index) }]);
          pieChart.update("none");
        }
      });
      button.addEventListener("mouseleave", () => {
        hoveredPieId = null;
        showPieItem(selectedPieId);
        if (pieChart) { pieChart.setActiveElements([]); pieChart.update("none"); }
      });
      button.addEventListener("focus", () => { hoveredPieId = item.id; showPieItem(item.id); });
      button.addEventListener("blur", () => { hoveredPieId = null; showPieItem(selectedPieId); });
      button.addEventListener("click", () => {
        selectedPieId = selectedPieId === item.id ? null : item.id;
        showPieItem(selectedPieId);
        if (pieChart) { pieChart.setActiveElements(selectedPieId ? [{ datasetIndex: 0, index: Number(button.dataset.index) }] : []); pieChart.update("none"); }
      });
    });
    showPieItem(null);

    if (typeof window.Chart === "function") {
      pieChart = new window.Chart(canvas.getContext("2d"), {
        type: "doughnut",
        data: {
          labels: chartData.map(item => item.label),
          datasets: [{
            data: chartData.map(item => item.weight),
            backgroundColor: chartData.map(item => item.color),
            borderColor: "#ffffff",
            borderWidth: 2,
            hoverOffset: 9,
            spacing: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: "64%",
          animation: { duration: 850, easing: "easeOutQuart" },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label(context) {
                  const weight = Number(context.raw);
                  return " " + weight.toLocaleString("id-ID", { maximumFractionDigits: 4 }) + " (" + (weight / total * 100).toFixed(2) + "%)";
                }
              },
              backgroundColor: "#18181b",
              padding: 10,
              titleFont: { weight: "bold" },
              bodyFont: { size: 11 }
            }
          },
          onHover(event, activeElements) {
            if (activeElements.length && !selectedPieId) {
              const activeIndex = activeElements[0].index;
              hoveredPieId = chartData[activeIndex] ? chartData[activeIndex].id : null;
              showPieItem(hoveredPieId);
            } else if (!activeElements.length && !selectedPieId) {
              hoveredPieId = null;
              showPieItem(null);
            }
          },
          onClick(event, activeElements) {
            if (!activeElements.length) return;
            const index = activeElements[0].index;
            const id = chartData[index].id;
            selectedPieId = selectedPieId === id ? null : id;
            showPieItem(selectedPieId);
          }
        }
      });
    } else {
      const stops = [];
      let cursor = 0;
      chartData.forEach(item => {
        const end = cursor + item.weight / total * 100;
        stops.push(item.color + " " + cursor.toFixed(3) + "% " + end.toFixed(3) + "%");
        cursor = end;
      });
      const wrap = canvas.parentElement;
      canvas.remove();
      wrap.insertAdjacentHTML("afterbegin", '<div class="pie-fallback-donut" style="background:conic-gradient(' + stops.join(",") +
        ')"><div class="pie-fallback-hole"><strong>100.00%</strong><span>Total bobot</span></div></div>');
    }
  }

  function renderRankingChart(items) {
    const canvas = document.getElementById("ranking-chart");
    if (!canvas || !items.length) return;
    if (rankingChart) { rankingChart.destroy(); rankingChart = null; }
    selectedRankingId = items[0].id;
    updateRankingReadout(items, items[0].id);

    if (typeof window.Chart === "function") {
      rankingChart = new window.Chart(canvas.getContext("2d"), {
        type: "bar",
        data: {
          labels: items.map(item => item.name),
          datasets: [{
            label: "Nilai preferensi",
            data: items.map(item => item.score),
            backgroundColor: items.map((item, index) => COLORS[index % COLORS.length]),
            borderRadius: 6,
            borderSkipped: false,
            barPercentage: 0.72,
            categoryPercentage: 0.78
          }]
        },
        options: {
          indexAxis: "y",
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 900, easing: "easeOutQuart" },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: { label(context) { return " Nilai preferensi: " + Number(context.raw).toFixed(6); } },
              backgroundColor: "#18181b",
              padding: 10
            }
          },
          scales: {
            x: { beginAtZero: true, suggestedMax: Math.max(...items.map(item => item.score)) * 1.12, display: false, grid: { display: false } },
            y: { grid: { display: false }, border: { display: false }, ticks: { color: "#52525b", font: { size: 10 } } }
          },
          onClick(event, activeElements) {
            if (!activeElements.length) return;
            const item = items[activeElements[0].index];
            selectedRankingId = selectedRankingId === item.id ? null : item.id;
            updateRankingReadout(items, selectedRankingId);
            if (rankingChart) {
              rankingChart.data.datasets[0].backgroundColor = items.map((entry, index) =>
                selectedRankingId && selectedRankingId !== entry.id ? "#d4d4d8" : COLORS[index % COLORS.length]);
              rankingChart.update();
            }
          }
        }
      });
    } else {
      const maximum = Math.max(...items.map(item => item.score), 0) || 1;
      const wrapper = document.getElementById("ranking-chart-wrap");
      wrapper.innerHTML = '<div class="chart-fallback-bars">' + items.map((item, index) =>
        '<button class="chart-fallback-row" data-action="ranking-select" data-id="' + escapeHtml(item.id) + '"><span>' + escapeHtml(item.name) +
        '</span><span class="chart-fallback-track"><i style="width:' + Math.max(0, item.score / maximum * 100) + '%;background:' + COLORS[index % COLORS.length] +
        '"></i></span><strong>' + Number(item.score).toFixed(5) + "</strong></button>").join("") + "</div>";
    }
  }

  function updateRankingReadout(items, id) {
    const readout = document.getElementById("ranking-readout");
    if (!readout) return;
    const active = items.find(item => item.id === id) || null;
    const max = Math.max(...items.map(item => item.score), 0);
    readout.innerHTML = active ?
      "<span>PERINGKAT " + active.rank + "</span><strong>" + escapeHtml(active.name) + "</strong><b>" + Number(active.score).toFixed(6) +
      "</b><small>" + (max > 0 ? (active.score / max * 100).toFixed(2) + "% dari skor tertinggi" : "Tidak ada nilai preferensi") +
      '</small><button class="chart-clear-selection" data-action="clear-ranking">Hapus pilihan</button>' :
      '<span>NILAI PREFERENSI</span><strong>Pilih alternatif</strong><b> </b><small>Pilih bar untuk melihat detail alternatif.</small>';
  }

  function renderCharts() {
    const path = currentPath();
    if (path === "/weights") {
      const items = state.criteria.map(criterion => ({ id: criterion.id, label: criterion.name || "Kriteria tanpa nama", weight: Number(criterion.weight) }));
      renderPieChart(items, "weight-chart", "weight-center", "weight-readout", "weight-legend");
    }
    if (path === "/results" && state.lastResult) {
      const rankingItems = state.lastResult.results.map(item => ({ id: item.alternative_id, name: item.alternative_name, rank: item.rank, score: item.final_score }));
      const weightItems = state.lastResult.normalized_weights.map(item => ({ id: item.criterion_id, label: item.name, weight: item.normalized_weight }));
      renderRankingChart(rankingItems);
      renderPieChart(weightItems, "result-weight-chart", "result-weight-center", "result-weight-readout", "result-weight-legend");
    }
  }

  function render() {
    if (pieChart) { pieChart.destroy(); pieChart = null; }
    if (rankingChart) { rankingChart.destroy(); rankingChart = null; }
    const path = currentPath();
    let content;
    switch (path) {
      case "/alternatives": content = alternativesPage(); break;
      case "/criteria": content = criteriaPage(); break;
      case "/weights": content = weightsPage(); break;
      case "/assessments": content = assessmentsPage(); break;
      case "/calculation": content = calculationPage(); break;
      case "/results": content = resultsPage(); break;
      default: content = dashboardPage(); break;
    }
    shell(content);
    renderCharts();
  }

  function refreshWeightNumbers() {
    const total = totalWeight();
    const valid = total > 0 && state.criteria.every(criterion => Number.isFinite(Number(criterion.weight)) && Number(criterion.weight) >= 0);
    const totalInput = document.getElementById("weight-total-input");
    const normalized = document.getElementById("weight-total-normalized");
    if (totalInput) totalInput.textContent = total.toLocaleString("id-ID", { maximumFractionDigits: 4 });
    if (normalized) {
      normalized.textContent = valid ? "100.00%" : "Belum valid";
      normalized.classList.toggle("text-success", valid);
      normalized.classList.toggle("text-danger", !valid);
    }
    state.criteria.forEach(criterion => {
      const percent = total > 0 ? Number(criterion.weight) / total * 100 : 0;
      const bar = document.querySelector('[data-weight-bar="' + CSS.escape(criterion.id) + '"]');
      const ratio = document.querySelector('[data-weight-ratio="' + CSS.escape(criterion.id) + '"]');
      if (bar) bar.style.width = Math.max(0, Math.min(percent, 100)) + "%";
      if (ratio) ratio.textContent = percent.toFixed(2) + "%";
    });
    const items = state.criteria.map(criterion => ({ id: criterion.id, label: criterion.name || "Kriteria tanpa nama", weight: Number(criterion.weight) }));
    const layout = document.querySelector(".chart-surface .weight-chart-layout");
    if (layout) {
      layout.outerHTML = pieMarkup("weight-chart", items, "weight-center", "weight-readout", "weight-legend");
      renderPieChart(items, "weight-chart", "weight-center", "weight-readout", "weight-legend");
    }
  }

  function refreshScoreProgress() {
    const total = state.alternatives.length * state.criteria.length;
    const filled = filledScoreCount();
    const count = document.getElementById("score-count");
    const progress = document.getElementById("score-progress");
    const label = document.getElementById("score-progress-label");
    if (count) count.textContent = filled + " / " + total + " terisi";
    if (progress) progress.style.width = (total ? filled / total * 100 : 0) + "%";
    if (label) label.textContent = (total ? Math.round(filled / total * 100) : 0) + "% lengkap";
  }

  function clearResult() {
    state.lastResult = null;
  }

  function addAlternative() {
    const id = makeId("alt");
    const number = state.alternatives.length + 1;
    const scoreRow = {};
    state.criteria.forEach(criterion => { scoreRow[criterion.id] = ""; });
    state.scores[id] = scoreRow;
    state.alternatives.push({ id, code: "A" + number, name: "Alternatif " + number, ecosystem: "" });
    clearResult();
    persist();
    render();
  }

  function removeAlternative(id) {
    state.alternatives = state.alternatives.filter(item => item.id !== id);
    delete state.scores[id];
    clearResult();
    persist();
    render();
  }

  function addCriterion() {
    const id = makeId("criterion");
    const number = state.criteria.length + 1;
    state.criteria.push({ id, name: "Kriteria " + number, description: "", type: "benefit", weight: 0 });
    state.alternatives.forEach(alternative => {
      if (!state.scores[alternative.id]) state.scores[alternative.id] = {};
      state.scores[alternative.id][id] = "";
    });
    clearResult();
    persist();
    render();
  }

  function removeCriterion(id) {
    state.criteria = state.criteria.filter(item => item.id !== id);
    state.alternatives.forEach(alternative => {
      if (state.scores[alternative.id]) delete state.scores[alternative.id][id];
    });
    clearResult();
    persist();
    render();
  }

  function resetWorkspace() {
    if (!window.confirm("Reset seluruh data workspace ke konfigurasi awal?")) return;
    state = makeDefaultState();
    selectedPieId = null;
    selectedRankingId = null;
    persist();
    render();
  }

  async function calculate() {
    const validation = calculationValidation();
    if (!validation.valid) {
      const area = document.getElementById("calculation-error");
      if (area) area.innerHTML = '<div class="alert" role="alert">Periksa kembali data alternatif, kriteria, bobot, dan nilai penilaian. Semua nama harus diisi, total bobot harus valid, dan seluruh nilai harus berada pada skala 1 sampai 5 dengan maksimal 3 angka di belakang koma.</div>';
      return;
    }
    calculationBusy = true;
    const button = document.querySelector('[data-action="calculate"]');
    if (button) { button.disabled = true; button.textContent = "Menghitung..."; }
    const payload = {
      criteria: state.criteria.map(criterion => ({
        id: criterion.id,
        name: String(criterion.name).trim(),
        weight: Number(criterion.weight),
        type: criterion.type
      })),
      alternatives: state.alternatives.map(alternative => ({
        id: alternative.id,
        name: String(alternative.name).trim(),
        scores: state.criteria.map(criterion => Number(state.scores[alternative.id][criterion.id])),
        respondent_count: state.bayesianSmoothing.enabled
          ? Number(state.bayesianSmoothing.respondentCounts[alternative.id])
          : null
      })),
      bayesian_smoothing: {
        enabled: state.bayesianSmoothing.enabled,
        prior_strength: Number(state.bayesianSmoothing.priorStrength)
      }
    };
    try {
      const response = await fetch("/api/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Perhitungan tidak dapat diselesaikan.");
      state.lastResult = data;
      persist();
      history.pushState({}, "", "/results");
      calculationBusy = false;
      render();
      window.scrollTo(0, 0);
    } catch (error) {
      calculationBusy = false;
      const area = document.getElementById("calculation-error");
      if (area) area.innerHTML = '<div class="alert" role="alert">' + escapeHtml(error.message || "Terjadi kesalahan saat menghitung SAW.") + "</div>";
      const currentButton = document.querySelector('[data-action="calculate"]');
      if (currentButton) { currentButton.disabled = false; currentButton.textContent = "Jalankan perhitungan SAW"; }
    }
  }

  function csvQuote(value) {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  function exportCsv() {
    if (!state.lastResult) return;
    const criteria = state.criteria;
    const criterionHeaders = criteria.map((criterion, index) => "C" + (index + 1) + " " + criterion.name);
    const smoothing = state.lastResult.bayesian_smoothing;
    const smoothedByAlternative = smoothing
      ? new Map(smoothing.smoothed_matrix.map(row => [row.alternative_id, row.values]))
      : null;
    const headers = [
      "Peringkat", "Alternatif",
      ...criterionHeaders,
      ...(smoothing ? criterionHeaders.map(name => "Skor Bayesian " + name) : []),
      ...criterionHeaders.map(name => "Normalisasi " + name),
      ...criterionHeaders.map(name => "Nilai terbobot " + name),
      "Nilai preferensi"
    ];
    const rows = [headers, ...state.lastResult.results.map(item => {
      const raw = criteria.map(criterion => state.scores[item.alternative_id] && state.scores[item.alternative_id][criterion.id] || "");
      const smoothed = smoothing ? (smoothedByAlternative.get(item.alternative_id) || []) : [];
      return [item.rank, item.alternative_name, ...raw, ...smoothed, ...item.normalized_scores, ...item.weighted_scores, item.final_score];
    })];
    const csv = "\uFEFF" + rows.map(row => row.map(csvQuote).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "hasil-perhitungan-saw.csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function navigate(href) {
    if (href === currentPath()) return;
    history.pushState({}, "", href);
    render();
    window.scrollTo(0, 0);
  }

  root.addEventListener("click", event => {
    const link = event.target.closest("a[data-link]");
    if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.button === 0) {
      event.preventDefault();
      navigate(link.getAttribute("href"));
      return;
    }
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    if (action === "reset") resetWorkspace();
    if (action === "add-alternative") addAlternative();
    if (action === "remove-alternative") removeAlternative(button.dataset.id);
    if (action === "add-criterion") addCriterion();
    if (action === "remove-criterion") removeCriterion(button.dataset.id);
    if (action === "calculate") calculate();
    if (action === "export-csv") exportCsv();
    if (action === "ranking-select") {
      const items = state.lastResult.results.map(item => ({ id: item.alternative_id, name: item.alternative_name, rank: item.rank, score: item.final_score }));
      selectedRankingId = button.dataset.id;
      updateRankingReadout(items, selectedRankingId);
      root.querySelectorAll(".chart-fallback-row").forEach(row => row.style.opacity = row.dataset.id === selectedRankingId ? "1" : ".55");
    }
    if (action === "clear-ranking") {
      selectedRankingId = null;
      const items = state.lastResult.results.map(item => ({ id: item.alternative_id, name: item.alternative_name, rank: item.rank, score: item.final_score }));
      updateRankingReadout(items, null);
    }
    if (action === "pie-select") {
      const chartId = button.dataset.chart;
      const collection = chartId === "weight-chart" ?
        state.criteria.map(item => ({ id: item.id, label: item.name || "Kriteria tanpa nama", weight: Number(item.weight) })) :
        state.lastResult.normalized_weights.map(item => ({ id: item.criterion_id, label: item.name, weight: item.normalized_weight }));
      const active = collection.find(item => item.id === button.dataset.id);
      if (active) {
        const total = collection.reduce((sum, item) => sum + item.weight, 0);
        const readoutId = chartId === "weight-chart" ? "weight-readout" : "result-weight-readout";
        const centerId = chartId === "weight-chart" ? "weight-center" : "result-weight-center";
        const percentage = total > 0 ? active.weight / total * 100 : 0;
        const readout = document.getElementById(readoutId);
        const center = document.getElementById(centerId);
        if (readout) readout.innerHTML = "<span>" + escapeHtml(active.label) + "</span><strong>" + percentage.toFixed(2) + "%</strong><small>Nilai bobot: " + active.weight.toLocaleString("id-ID", { maximumFractionDigits: 4 }) + "</small>";
        if (center) center.innerHTML = "<span>" + escapeHtml(active.label) + "</span><strong>" + percentage.toFixed(2) + "%</strong><small>" + active.weight.toLocaleString("id-ID", { maximumFractionDigits: 4 }) + " poin</small>";
        root.querySelectorAll('[data-chart="' + chartId + '"]').forEach(item => item.classList.toggle("is-active", item === button));
      }
    }
  });

  root.addEventListener("input", event => {
    const target = event.target;
    const kind = target.dataset.kind;
    if (!kind) return;
    if (kind === "alternative") {
      const item = state.alternatives.find(alternative => alternative.id === target.dataset.id);
      if (item) item[target.dataset.field] = target.value;
      clearResult();
      persist();
    }
    if (kind === "criterion") {
      const item = state.criteria.find(criterion => criterion.id === target.dataset.id);
      if (item) item[target.dataset.field] = target.value;
      clearResult();
      persist();
    }
    if (kind === "weight") {
      const item = state.criteria.find(criterion => criterion.id === target.dataset.id);
      if (item) item.weight = target.value === "" ? 0 : Number(target.value);
      clearResult();
      persist();
      refreshWeightNumbers();
    }
    if (kind === "score") {
      if (!state.scores[target.dataset.alt]) state.scores[target.dataset.alt] = {};
      state.scores[target.dataset.alt][target.dataset.criterion] = target.value;
      clearResult();
      persist();
      refreshScoreProgress();
    }
    if (kind === "bayesian-prior-strength") {
      state.bayesianSmoothing.priorStrength = target.value;
      clearResult();
      persist();
    }
    if (kind === "bayesian-respondent-count") {
      state.bayesianSmoothing.respondentCounts[target.dataset.alt] = target.value;
      clearResult();
      persist();
    }
  });

  root.addEventListener("change", event => {
    const target = event.target;
    if (target.dataset.kind === "criterion-type") {
      const item = state.criteria.find(criterion => criterion.id === target.dataset.id);
      if (item) item.type = target.value === "cost" ? "cost" : "benefit";
      clearResult();
      persist();
      render();
    }
    if (target.dataset.kind === "require-weight-100") {
      state.requireWeight100 = target.checked;
      clearResult();
      persist();
    }
    if (target.dataset.kind === "bayesian-enabled") {
      state.bayesianSmoothing.enabled = target.checked;
      clearResult();
      persist();
      render();
    }
  });

  window.addEventListener("popstate", render);
  render();
})();
