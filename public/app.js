const views = [
  { id: 'groups', label: 'Groepen' },
  { id: 'settings', label: 'Instellingen' },
  { id: 'group', label: 'Groep' },
  { id: 'group-report', label: 'Groepsrapport' },
  { id: 'student-report', label: 'Leerlingenrapport' },
  { id: 'student', label: 'Leerling' },
  { id: 'quick', label: 'Snel beoordelen' }
];

const ui = {
  groupId: null,
  groupReportLine: 'all',
  period: 1,
  quickGroupId: null,
  quickPeriod: 1,
  quickLineId: null,
  studentId: null,
  frameworkPeriod: 1,
  frameworkLineId: null,
  frameworkBuild: '3/4',
  reportGroupId: null,
  reportStudentId: null
};

const app = document.querySelector('#app');
const nav = document.querySelector('#main-nav');
const undoButton = document.querySelector('#undo-button');
const logoutButton = document.querySelector('#logout-button');
const toast = document.querySelector('#toast');
let data = null;
let currentView = 'groups';
let toastTimer = null;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

function formatDecimal(value) {
  return value === null || value === undefined
    ? '–'
    : Number(value).toFixed(1).replace('.', ',');
}

function defaultSchoolYear() {
  if (data.state.groups[0]) return data.state.groups[0].schoolYear;
  const now = new Date();
  const year = now.getFullYear();
  const startYear = now.getMonth() >= 7 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
}

function reportBarRow(label, value, className = '') {
  const numeric = Number(value);
  const width = value === null || value === undefined || !Number.isFinite(numeric)
    ? 0
    : Math.max(0, Math.min(100, (numeric / 5) * 100));
  return `<div class="report-bar-row ${className}"><div class="report-bar-label">${escapeHtml(label)}</div><div class="report-bar-track"><div class="report-bar-fill" style="width:${width}%"></div></div><div class="report-bar-value">${formatDecimal(value)}</div></div>`;
}

function studentName(student) {
  return `${student.firstName} ${student.lastInitial}.`;
}

function groupById(groupId) {
  return data.state.groups.find((group) => group.id === groupId) || null;
}

function studentById(studentId) {
  return data.state.students.find((student) => student.id === studentId) || null;
}

function studentsForGroup(groupId) {
  return data.state.students.filter((student) => student.groupId === groupId);
}

function lineById(lineId) {
  return data.kader.learningLines.find((line) => line.id === lineId) || null;
}

function enabledLines() {
  return data.kader.learningLines.filter((line) => !line.flag || data.kader.featureFlags[line.flag] === true);
}

function trackedLineIds(period) {
  return data.kader.periodConfig[String(period)] || [];
}

function trackedLines(period) {
  return trackedLineIds(period).map(lineById).filter((line) => line && enabledLines().some((item) => item.id === line.id));
}

function sortedAssessments(studentId) {
  return data.state.assessments
    .filter((assessment) => assessment.studentId === studentId)
    .sort((a, b) => a.schoolYear.localeCompare(b.schoolYear) || a.period - b.period || a.date.localeCompare(b.date));
}

function latestFor(studentId, learningLineId, period, schoolYear) {
  const matches = data.state.assessments.filter((assessment) =>
    assessment.studentId === studentId &&
    assessment.learningLineId === learningLineId &&
    assessment.period === Number(period) &&
    assessment.schoolYear === schoolYear
  );
  matches.sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));
  return matches.at(-1) || null;
}

function reportAccess(student) {
  const overrides = data.state.reportSettings.overrides || [];
  const override = overrides.find((item) => item.targetType === 'student' && item.targetId === student.id) ||
    overrides.find((item) => item.targetType === 'group' && item.targetId === student.groupId) || null;
  const availableDate = override?.availableDate || null;
  return {
    available: override?.available === true,
    availableDate,
    visible: override?.available === true && (!availableDate || availableDate <= todayInput()),
    form: override?.form || data.state.reportSettings.defaultForm || 'both',
    isStudentOverride: override?.targetType === 'student'
  };
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/api/auth/')) {
      setTimeout(() => renderAuth(false), 0);
    }
    const error = new Error(payload.error || 'Er ging iets mis.');
    error.status = response.status;
    throw error;
  }
  return payload;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 4500);
}

function ensureUi() {
  if (!groupById(ui.groupId)) ui.groupId = data.state.groups[0]?.id || null;
  const reportLineIds = new Set(Object.values(data.kader.periodConfig).flat());
  if (ui.groupReportLine !== 'all' && !reportLineIds.has(ui.groupReportLine)) ui.groupReportLine = 'all';
  if (!groupById(ui.quickGroupId)) ui.quickGroupId = data.state.groups[0]?.id || null;
  if (!studentById(ui.studentId)) ui.studentId = data.state.students[0]?.id || null;
  if (!groupById(ui.reportGroupId)) ui.reportGroupId = data.state.groups[0]?.id || null;
  const reportStudents = studentsForGroup(ui.reportGroupId);
  if (!reportStudents.some((student) => student.id === ui.reportStudentId)) {
    ui.reportStudentId = reportStudents[0]?.id || null;
  }
  if (!lineById(ui.quickLineId) || !trackedLineIds(ui.quickPeriod).includes(ui.quickLineId)) {
    ui.quickLineId = trackedLineIds(ui.quickPeriod)[0] || null;
  }
  if (!lineById(ui.frameworkLineId)) ui.frameworkLineId = data.kader.learningLines[0]?.id || null;
  if (!data.kader.builds.includes(ui.frameworkBuild)) ui.frameworkBuild = data.kader.builds[0];
}

async function refresh() {
  data = await api('/api/bootstrap');
  undoButton.disabled = !data.canUndo;
  ensureUi();
}

function renderNav() {
  nav.hidden = true;
  nav.innerHTML = '';
}

function navigate(viewId) {
  if (location.hash === `#${viewId}`) {
    currentView = viewId;
    renderCurrentView();
  } else {
    location.hash = viewId;
  }
}

function groupOptions(selectedId) {
  return data.state.groups.map((group) =>
    `<option value="${escapeHtml(group.id)}" ${group.id === selectedId ? 'selected' : ''}>${escapeHtml(group.name)} (${escapeHtml(group.build)})</option>`
  ).join('');
}

function periodOptions(selected) {
  return data.kader.periods.map((period) =>
    `<option value="${period}" ${Number(selected) === period ? 'selected' : ''}>Periode ${period}</option>`
  ).join('');
}

function studentOptions(selectedId, groupId = null) {
  return data.state.students
    .filter((student) => !groupId || student.groupId === groupId)
    .map((student) => {
      const group = groupById(student.groupId);
      return `<option value="${escapeHtml(student.id)}" ${student.id === selectedId ? 'selected' : ''}>${escapeHtml(`${group?.name || ''} – ${studentName(student)}`)}</option>`;
    }).join('');
}

function renderAuth(setupRequired) {
  undoButton.hidden = true;
  logoutButton.hidden = true;
  nav.hidden = true;
  nav.innerHTML = '';
  app.innerHTML = `
    <section class="card auth-card">
      <h2>${setupRequired ? 'Account aanmaken' : 'Inloggen'}</h2>
      <p>${setupRequired ? 'Maak het eerste docentaccount aan.' : 'Log in om CousMetrics te openen.'}</p>
      <form id="auth-form" class="form-grid">
        ${setupRequired ? '<label>Naam<input id="auth-name" autocomplete="name" required></label>' : ''}
        <label>E-mailadres<input id="auth-email" type="email" autocomplete="email" required></label>
        <label>Wachtwoord<input id="auth-password" type="password" autocomplete="${setupRequired ? 'new-password' : 'current-password'}" minlength="8" required></label>
        <button type="submit" class="primary">${setupRequired ? 'Account aanmaken' : 'Inloggen'}</button>
      </form>
    </section>`;
  app.querySelector('#auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = {
      email: app.querySelector('#auth-email').value,
      password: app.querySelector('#auth-password').value
    };
    if (setupRequired) body.name = app.querySelector('#auth-name').value;
    try {
      await api(setupRequired ? '/api/auth/setup' : '/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(body)
      });
      await refresh();
      startSync();
      await renderCurrentView();
    } catch (error) {
      showToast(error.message);
    }
  });
}

function startSync() {
  if (startSync.started) return;
  startSync.started = true;
  const synchronize = async () => {
    if (!data || document.activeElement?.matches('input, textarea, select')) return;
    try {
      await refresh();
      await renderCurrentView();
    } catch (error) {
      if (error.status !== 401) showToast(error.message);
    }
  };
  setInterval(synchronize, 15000);
  window.addEventListener('focus', synchronize);
}

function lineChartSvg(report) {
  const students = [...report.students].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const valid = students.map((item, index) => ({ item, index })).filter(({ item }) => item.score !== null && item.score !== undefined);
  if (!valid.length) return '<p class="muted">Nog geen scores om te tonen.</p>';
  const width = 900;
  const height = 430;
  const left = 55;
  const right = 25;
  const top = 35;
  const bottom = 115;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const x = (index) => students.length === 1 ? left + plotWidth / 2 : left + (index / (students.length - 1)) * plotWidth;
  const y = (value) => top + ((5 - Number(value)) / 4) * plotHeight;
  const grid = [1, 2, 3, 4, 5].map((level) => `
    <line x1="${left}" y1="${y(level)}" x2="${width - right}" y2="${y(level)}" class="chart-grid"/>
    <text x="${left - 12}" y="${y(level) + 4}" text-anchor="end" class="chart-axis">${level}</text>`).join('');
  const points = valid.map(({ item, index }) => {
    const student = studentById(item.studentId);
    return { x: x(index), y: y(item.score), name: studentName(student), score: item.score };
  });
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
  const studentLine = points.length > 1 ? `<path d="${path}" class="chart-student-line"/>` : '';
  const circles = points.map((point) => `<circle cx="${point.x}" cy="${point.y}" r="6" class="chart-student-point"><title>${escapeHtml(`${point.name}: ${formatDecimal(point.score)}`)}</title></circle>`).join('');
  const averageLine = report.classAverage !== null && report.classAverage !== undefined
    ? `<line x1="${left}" y1="${y(report.classAverage)}" x2="${width - right}" y2="${y(report.classAverage)}" class="chart-average-line"/>`
    : '';
  const labels = students.map((item, index) => {
    const student = studentById(item.studentId);
    const labelX = x(index);
    const labelY = height - 72;
    return `<text x="${labelX}" y="${labelY}" transform="rotate(-45 ${labelX} ${labelY})" text-anchor="end" class="chart-x-label">${escapeHtml(student.firstName)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Lijndiagram met leerlingenscores en klasgemiddelde" class="line-chart-svg">
    <text x="${left}" y="20" class="chart-title">Niveau (1–5)</text>
    ${grid}
    ${averageLine}
    ${studentLine}
    ${circles}
    ${labels}
    <g transform="translate(${left} ${height - 18})" class="chart-legend">
      <line x1="0" y1="0" x2="28" y2="0" class="chart-student-line"/>
      <text x="36" y="4">Leerlingen</text>
      <line x1="150" y1="0" x2="178" y2="0" class="chart-average-line"/>
      <text x="186" y="4">Klasgemiddelde</text>
    </g>
  </svg>`;
}

function startAssessment() {
  ui.quickGroupId = ui.groupId;
  ensureUi();
  navigate('quick');
}

function renderGroups() {
  const groups = data.state.groups.map((group) => {
    const count = studentsForGroup(group.id).length;
    return `<div class="group-card"><button type="button" class="group-open" data-group="${escapeHtml(group.id)}"><strong>${escapeHtml(group.name)}</strong><span>${escapeHtml(group.build)} · ${escapeHtml(group.schoolYear)}</span><span>${count} leerlingen</span></button><button type="button" class="secondary assess-group" data-group="${escapeHtml(group.id)}">Beoordelen</button><button type="button" class="danger delete-group" data-group="${escapeHtml(group.id)}">Verwijderen</button></div>`;
  }).join('');
  app.innerHTML = `
    <section class="card">
      <h2>Groepen</h2>
      <div class="group-grid">${groups || '<p class="muted">Nog geen groepen.</p>'}</div>
    </section>
    <section class="card">
      <details>
        <summary>Nieuwe groep importeren</summary>
        <form id="import-group-form">
          <div class="form-grid">
            <label>Groepnaam<input id="import-group-name" required></label>
            <label>Bouw<select id="import-group-build">${data.kader.builds.map((build) => `<option value="${escapeHtml(build)}">${escapeHtml(build)}</option>`).join('')}</select></label>
            <label>Schooljaar<input id="import-group-school-year" value="${escapeHtml(defaultSchoolYear())}" required></label>
            <label>Leerlingen-CSV (optioneel)<input type="file" id="import-group-file" accept=".csv,text/csv"></label>
          </div>
          <p class="muted">CSV-kolommen: voornaam;achternaam_initial</p>
          <button type="submit" class="primary">Groep importeren</button>
        </form>
      </details>
    </section>
    <section class="card">
      <h2>Instellingen</h2>
      <p>Pas het kader aan en schrijf de niveaus om.</p>
      <button type="button" id="open-settings" class="primary">Instellingen</button>
    </section>`;
  app.querySelectorAll('.group-open').forEach((button) => {
    button.addEventListener('click', () => {
      ui.groupId = button.dataset.group;
      navigate('group');
    });
  });
  app.querySelectorAll('.assess-group').forEach((button) => {
    button.addEventListener('click', () => {
      ui.groupId = button.dataset.group;
      startAssessment();
    });
  });
  app.querySelectorAll('.delete-group').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groupById(button.dataset.group);
      if (!group) return;
      const confirmed = window.confirm(`Weet je zeker dat je groep ${group.name} wilt verwijderen? Ook de leerlingen, assessments en rapportinstellingen van deze groep worden verwijderd.`);
      if (!confirmed) return;
      try {
        await api(`/api/groups/${encodeURIComponent(group.id)}`, { method: 'DELETE' });
        if (ui.groupId === group.id) ui.groupId = null;
        await refresh();
        showToast(`Groep ${group.name} verwijderd. Je kunt dit herstellen via Instellingen.`);
        renderGroups();
      } catch (error) {
        showToast(error.message);
      }
    });
  });
  app.querySelector('#open-settings').addEventListener('click', () => navigate('settings'));
  app.querySelector('#import-group-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = app.querySelector('#import-group-file').files[0];
    try {
      const csv = file ? await file.text() : null;
      const result = await api('/api/groups/import', {
        method: 'POST',
        body: JSON.stringify({
          name: app.querySelector('#import-group-name').value,
          build: app.querySelector('#import-group-build').value,
          schoolYear: app.querySelector('#import-group-school-year').value,
          csv
        })
      });
      ui.groupId = result.groupId;
      await refresh();
      showToast(`Groep geïmporteerd. ${result.imported} leerlingen toegevoegd.`);
      renderGroups();
    } catch (error) {
      showToast(error.message);
    }
  });
}

function renderGroupMenu() {
  const group = groupById(ui.groupId);
  if (!group) {
    navigate('groups');
    return;
  }
  app.innerHTML = `
    <section class="card">
      <a href="#groups" class="back-link">← Alle groepen</a>
      <h2>${escapeHtml(group.name)}</h2>
      <p>${escapeHtml(group.build)} · ${escapeHtml(group.schoolYear)}</p>
      <div class="menu-buttons">
        <button type="button" id="open-group-report" class="primary">Groepsrapport</button>
        <button type="button" id="open-student-report" class="secondary">Leerlingenrapport</button>
      </div>
    </section>`;
  app.querySelector('#open-group-report').addEventListener('click', () => navigate('group-report'));
  app.querySelector('#open-student-report').addEventListener('click', () => navigate('student-report'));
}

async function renderGroupReport() {
  const group = groupById(ui.groupId);
  if (!group) {
    navigate('groups');
    return;
  }
  const report = await api(`/api/groups/${encodeURIComponent(ui.groupId)}/report?line=${encodeURIComponent(ui.groupReportLine)}`);
  const chartTitle = ui.groupReportLine === 'all' ? 'Totaal bewegingsniveau' : report.selectedLineName;
  app.innerHTML = `
    <section class="card">
      <a href="#group" class="back-link">← ${escapeHtml(group.name)}</a>
      <h2>Groepsrapport</h2>
      <label>Weergave<select id="group-report-line">
        <option value="all" ${ui.groupReportLine === 'all' ? 'selected' : ''}>Totaal bewegingsniveau</option>
        ${report.lines.map((line) => `<option value="${escapeHtml(line.lineId)}" ${ui.groupReportLine === line.lineId ? 'selected' : ''}>${escapeHtml(line.lineName)} (gem. ${formatDecimal(line.average)})</option>`).join('')}
      </select></label>
      <p class="class-summary">${escapeHtml(chartTitle)} · klasgemiddelde: <strong>${formatDecimal(report.classAverage)}</strong></p>
    </section>
    <section class="card">
      <div class="line-chart">${lineChartSvg(report)}</div>
    </section>`;
  app.querySelector('#group-report-line').addEventListener('change', (event) => {
    ui.groupReportLine = event.target.value;
    renderGroupReport().catch((error) => showToast(error.message));
  });
}

function renderStudentReport() {
  const group = groupById(ui.groupId);
  const students = studentsForGroup(ui.groupId);
  app.innerHTML = `
    <section class="card">
      <a href="#group" class="back-link">← ${escapeHtml(group.name)}</a>
      <h2>Leerlingenrapport</h2>
      <div class="student-report-list">
        ${students.map((student) => `<button type="button" class="student-report-button" data-student="${escapeHtml(student.id)}">${escapeHtml(studentName(student))}</button>`).join('') || '<p class="muted">Geen leerlingen in deze groep.</p>'}
      </div>
    </section>`;
  app.querySelectorAll('.student-report-button').forEach((button) => {
    button.addEventListener('click', () => {
      ui.studentId = button.dataset.student;
      navigate('student');
    });
  });
}

async function renderStudentDetail() {
  const progress = await api(`/api/students/${encodeURIComponent(ui.studentId)}/progress`);
  const cards = progress.lines.map((line) => `
    <section class="card">
      <h3>${escapeHtml(line.lineName)}</h3>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Niveau</th>${line.periods.map((period) => `<th>Periode ${period.period}</th>`).join('')}<th>Gemiddelde</th></tr></thead>
          <tbody><tr><td>Score</td>${line.periods.map((period) => `<td>${period.level ?? '–'}</td>`).join('')}<td><strong>${formatDecimal(line.average)}</strong></td></tr></tbody>
        </table>
      </div>
    </section>`).join('');
  app.innerHTML = `
    <section class="card">
      <a href="#student-report" class="back-link">← Leerlingenrapport</a>
      <h2>${escapeHtml(studentName(progress.student))}</h2>
      <p>${escapeHtml(progress.group.name)} · totaal gemiddelde over alle perioden en leerlijnen: <strong>${formatDecimal(progress.overallAverage)}</strong></p>
    </section>
    ${cards || '<p class="muted">Geen leerlijnen beschikbaar.</p>'}`;
}

async function renderOverview() {
  const group = groupById(ui.groupId);
  const overview = await api(`/api/groups/${encodeURIComponent(ui.groupId)}/overview?period=${ui.period}`);
  const formatDecimal = (value) => value === null || value === undefined
    ? '–'
    : Number(value).toFixed(1).replace('.', ',');
  const formatDifference = (value) => {
    if (value === null || value === undefined) return '';
    const rounded = Number(Number(value).toFixed(1));
    if (rounded === 0) return '0';
    return `${rounded > 0 ? '+' : ''}${String(rounded).replace('.', ',')}`;
  };
  const lines = overview.lines;
  const students = overview.students;
  const classRow = `<tr class="class-average-row"><td>Klasgemiddelde</td>${lines.map((line) => `<td>${formatDecimal(line.average)}</td>`).join('')}<td>${formatDecimal(overview.classAverage)}</td></tr>`;
  const rows = students.map((item) => {
    const student = studentById(item.studentId);
    const cells = item.levels.map((cell) => {
      if (cell.level === null) return '<td><span class="muted">–</span></td>';
      const comparisonClass = cell.difference > 0 ? 'above' : cell.difference < 0 ? 'below' : 'equal';
      return `<td><span class="level-badge">${cell.level}</span> <span class="comparison ${comparisonClass}">${formatDifference(cell.difference)}</span></td>`;
    }).join('');
    return `<tr><td>${escapeHtml(studentName(student))}</td>${cells}<td><strong>${formatDecimal(item.average)}</strong></td></tr>`;
  }).join('');
  app.innerHTML = `
    <section class="card">
      <h2>Groepsoverzicht</h2>
      <div class="filters">
        <label>Groep<select id="overview-group">${groupOptions(ui.groupId)}</select></label>
        <label>Periode<select id="overview-period">${periodOptions(ui.period)}</select></label>
      </div>
    </section>
    <section class="card">
      <h3>${escapeHtml(group?.name || overview.group.name)} · periode ${ui.period}</h3>
      <p class="class-summary">Klasgemiddelde over alle gevolgde leerlijnen: <strong>${formatDecimal(overview.classAverage)}</strong></p>
      ${students.length && lines.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Leerling</th>${lines.map((line) => `<th>${escapeHtml(line.lineName)}</th>`).join('')}<th>Gem.</th></tr></thead>
            <tbody>${classRow}${rows}</tbody>
          </table>
        </div>` : '<p class="muted">Geen leerlingen of gevolgde leerlijnen.</p>'}
      <p class="muted">Bij elk niveau staat het verschil met het gemiddelde van die leerlijn. Gemiddelden zijn afgerond op één decimaal.</p>
    </section>`;
  app.querySelector('#overview-group').addEventListener('change', (event) => {
    ui.groupId = event.target.value;
    renderOverview().catch((error) => showToast(error.message));
  });
  app.querySelector('#overview-period').addEventListener('change', (event) => {
    ui.period = Number(event.target.value);
    renderOverview().catch((error) => showToast(error.message));
  });
}

function renderQuickAssess() {
  const group = groupById(ui.quickGroupId);
  const line = lineById(ui.quickLineId);
  const lines = trackedLines(ui.quickPeriod);
  if (!group || !line) {
    app.innerHTML = '<div class="card error">Kies een groep, periode en gevolgde leerlijn.</div>';
    return;
  }
  const schoolYear = group.schoolYear;
  const students = studentsForGroup(ui.quickGroupId);
  const levelDescriptions = [1, 2, 3, 4, 5].map((level) =>
    `<li><strong>${level}:</strong> ${escapeHtml(line.levels?.[group.build]?.[level] || 'Nog niet ingevuld.')}</li>`
  ).join('');
  const rows = students.map((student) => {
    const assessment = latestFor(student.id, line.id, ui.quickPeriod, schoolYear);
    const buttons = [1, 2, 3, 4, 5].map((level) =>
      `<button type="button" class="level-button ${assessment?.level === level ? 'active' : ''}" data-student="${escapeHtml(student.id)}" data-level="${level}" aria-label="Niveau ${level} voor ${escapeHtml(studentName(student))}">${level}</button>`
    ).join('');
    return `
      <div class="student-row">
        <div>
          <div class="student-name">${escapeHtml(studentName(student))}</div>
          ${assessment?.note ? `<div class="note-preview">Opmerking: ${escapeHtml(assessment.note)}</div>` : ''}
          <div class="row-actions"><button type="button" class="secondary note-button" data-student="${escapeHtml(student.id)}">Opmerking</button></div>
        </div>
        <div class="level-buttons">${buttons}</div>
      </div>`;
  }).join('');
  app.innerHTML = `
    <section class="card">
      <a href="#groups" class="back-link">← Alle groepen</a>
      <h2>Snel beoordelen</h2>
      <div class="filters">
        <label>Groep<select id="quick-group">${groupOptions(ui.quickGroupId)}</select></label>
        <label>Periode<select id="quick-period">${periodOptions(ui.quickPeriod)}</select></label>
        <label>Leerlijn<select id="quick-line">${lines.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === line.id ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select></label>
      </div>
      <details class="level-help">
        <summary>Niveaubeschrijvingen en opdracht</summary>
        <p><strong>Opdracht (${escapeHtml(group.build)}):</strong> ${escapeHtml(line.assignments?.[group.build] || 'Nog niet ingevuld.')}</p>
        <ol>${levelDescriptions}</ol>
      </details>
      <p class="muted">Eén tik op 1 t/m 5 slaat direct op. De gemarkeerde knop is het laatst opgeslagen niveau.</p>
    </section>
    <section class="student-list">${rows || '<p class="muted">Geen leerlingen in deze groep.</p>'}</section>`;
  app.querySelector('#quick-group').addEventListener('change', (event) => {
    ui.quickGroupId = event.target.value;
    renderQuickAssess();
  });
  app.querySelector('#quick-period').addEventListener('change', (event) => {
    ui.quickPeriod = Number(event.target.value);
    ui.quickLineId = trackedLineIds(ui.quickPeriod)[0] || null;
    renderQuickAssess();
  });
  app.querySelector('#quick-line').addEventListener('change', (event) => {
    ui.quickLineId = event.target.value;
    renderQuickAssess();
  });
  app.querySelectorAll('.level-button').forEach((button) => {
    button.addEventListener('click', async () => {
      const studentId = button.dataset.student;
      const existing = latestFor(studentId, line.id, ui.quickPeriod, schoolYear);
      try {
        await api('/api/assessments', {
          method: 'PUT',
          body: JSON.stringify({
            studentId,
            learningLineId: line.id,
            period: ui.quickPeriod,
            schoolYear,
            level: Number(button.dataset.level),
            date: existing?.date || todayInput(),
            note: existing?.note || ''
          })
        });
        await refresh();
        showToast('Niveau direct opgeslagen. Je kunt de wijziging herstellen.');
        renderQuickAssess();
      } catch (error) {
        showToast(error.message);
      }
    });
  });
  app.querySelectorAll('.note-button').forEach((button) => {
    button.addEventListener('click', async () => {
      const studentId = button.dataset.student;
      const existing = latestFor(studentId, line.id, ui.quickPeriod, schoolYear);
      if (!existing) {
        showToast('Kies eerst een niveau voordat je een opmerking toevoegt.');
        return;
      }
      const note = window.prompt('Opmerking (optioneel)', existing.note || '');
      if (note === null) return;
      try {
        await api('/api/assessments', {
          method: 'PUT',
          body: JSON.stringify({
            studentId,
            learningLineId: line.id,
            period: ui.quickPeriod,
            schoolYear,
            level: existing.level,
            date: existing.date,
            note
          })
        });
        await refresh();
        showToast('Opmerking opgeslagen.');
        renderQuickAssess();
      } catch (error) {
        showToast(error.message);
      }
    });
  });
}

function renderStudent() {
  const student = studentById(ui.studentId);
  const cards = enabledLines().map((line) => {
    const assessments = sortedAssessments(ui.studentId).filter((assessment) => assessment.learningLineId === line.id);
    const bars = assessments.map((assessment) => `
      <div class="bar-item">
        <div class="bar-value">${assessment.level}</div>
        <div class="bar-track"><div class="bar-fill" style="height:${assessment.level * 20}%"></div></div>
        <div class="bar-label">P${assessment.period}<br>${escapeHtml(assessment.schoolYear)}</div>
      </div>`).join('');
    return `
      <section class="card">
        <h3>${escapeHtml(line.name)}</h3>
        ${assessments.length ? `<div class="chart">${bars}</div>` : '<p class="muted">Nog geen beoordelingen.</p>'}
      </section>`;
  }).join('');
  app.innerHTML = `
    <section class="card no-print">
      <h2>Ontwikkeling leerling</h2>
      <label>Leerling<select id="student-select">${studentOptions(ui.studentId)}</select></label>
    </section>
    <h2>${escapeHtml(student ? studentName(student) : '')}</h2>
    ${cards}`;
  app.querySelector('#student-select').addEventListener('change', (event) => {
    ui.studentId = event.target.value;
    renderStudent();
  });
}

function renderFramework() {
  const tracked = trackedLineIds(ui.frameworkPeriod);
  const checks = enabledLines().map((line) =>
    `<label class="checkbox-label"><input type="checkbox" value="${escapeHtml(line.id)}" ${tracked.includes(line.id) ? 'checked' : ''}> ${escapeHtml(line.name)}</label>`
  ).join('');
  const flagged = data.kader.learningLines.filter((line) => line.flag);
  const flagChecks = flagged.map((line) =>
    `<label class="checkbox-label"><input type="checkbox" data-flag="${escapeHtml(line.flag)}" ${data.kader.featureFlags[line.flag] ? 'checked' : ''}> ${escapeHtml(line.name)}</label>`
  ).join('');
  const line = lineById(ui.frameworkLineId);
  const build = ui.frameworkBuild;
  const levelFields = [1, 2, 3, 4, 5].map((level) =>
    `<label>Niveau ${level}<textarea data-level="${level}">${escapeHtml(line?.levels?.[build]?.[level] || '')}</textarea></label>`
  ).join('');
  app.innerHTML = `
    <section class="card">
      <a href="#groups" class="back-link">← Alle groepen</a>
      <h2>Instellingen</h2>
      <label>Periode<select id="framework-period">${periodOptions(ui.frameworkPeriod)}</select></label>
      <fieldset>
        <legend>Gevolgde leerlijnen (2 of 3)</legend>
        ${checks}
      </fieldset>
      <button type="button" id="save-period" class="primary">Periodieke leerlijnen opslaan</button>
    </section>
    <section class="card">
      <h3>Extra leerlijnen · feature flags</h3>
      <p class="muted">Standaard uit. Zet een flag aan om de leerlijn beschikbaar te maken.</p>
      ${flagChecks}
    </section>
    <section class="card">
      <h3>Opdrachten en niveaubeschrijvingen</h3>
      <div class="filters">
        <label>Leerlijn<select id="framework-line">${data.kader.learningLines.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === line?.id ? 'selected' : ''}>${escapeHtml(item.name)}${item.flag && !data.kader.featureFlags[item.flag] ? ' (uit)' : ''}</option>`).join('')}</select></label>
        <label>Bouw<select id="framework-build">${data.kader.builds.map((item) => `<option value="${escapeHtml(item)}" ${item === build ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('')}</select></label>
      </div>
      <label>Korte opdracht<textarea id="framework-assignment">${escapeHtml(line?.assignments?.[build] || '')}</textarea></label>
      <div class="form-grid">${levelFields}</div>
      <button type="button" id="save-line" class="primary">Teksten opslaan</button>
    </section>`;
  app.querySelector('#framework-period').addEventListener('change', (event) => {
    ui.frameworkPeriod = Number(event.target.value);
    renderFramework();
  });
  app.querySelector('#save-period').addEventListener('click', async () => {
    const learningLineIds = [...app.querySelectorAll('fieldset input:checked')].map((input) => input.value);
    try {
      await api('/api/kader/periods', {
        method: 'PUT',
        body: JSON.stringify({ period: ui.frameworkPeriod, learningLineIds })
      });
      await refresh();
      showToast('Periodieke leerlijnen opgeslagen.');
      renderFramework();
    } catch (error) {
      showToast(error.message);
    }
  });
  app.querySelectorAll('[data-flag]').forEach((input) => {
    input.addEventListener('change', async () => {
      const flags = {};
      app.querySelectorAll('[data-flag]').forEach((item) => {
        flags[item.dataset.flag] = item.checked;
      });
      try {
        await api('/api/kader/flags', { method: 'PUT', body: JSON.stringify({ flags }) });
        await refresh();
        showToast('Feature flags opgeslagen.');
        renderFramework();
      } catch (error) {
        showToast(error.message);
        renderFramework();
      }
    });
  });
  app.querySelector('#framework-line').addEventListener('change', (event) => {
    ui.frameworkLineId = event.target.value;
    renderFramework();
  });
  app.querySelector('#framework-build').addEventListener('change', (event) => {
    ui.frameworkBuild = event.target.value;
    renderFramework();
  });
  app.querySelector('#save-line').addEventListener('click', async () => {
    const assignments = Object.fromEntries(data.kader.builds.map((item) => [item, line?.assignments?.[item] || '']));
    const levels = Object.fromEntries(data.kader.builds.map((item) => [
      item,
      Object.fromEntries([1, 2, 3, 4, 5].map((level) => [level, line?.levels?.[item]?.[level] || '']))
    ]));
    assignments[build] = app.querySelector('#framework-assignment').value;
    levels[build] = Object.fromEntries([1, 2, 3, 4, 5].map((level) => [
      level,
      app.querySelector(`textarea[data-level="${level}"]`).value
    ]));
    try {
      await api(`/api/kader/lines/${encodeURIComponent(line.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ assignments, levels })
      });
      await refresh();
      showToast('Kaderteksten opgeslagen.');
      renderFramework();
    } catch (error) {
      showToast(error.message);
    }
  });
}

async function renderReports() {
  const group = groupById(ui.reportGroupId);
  const student = studentById(ui.reportStudentId);
  if (!group || !student) {
    app.innerHTML = '<div class="card error">Geen groep of leerling beschikbaar.</div>';
    return;
  }
  const report = await api(`/api/reports/${encodeURIComponent(student.id)}`);
  const access = reportAccess(student);
  const scale = [...data.state.reportSettings.gradeScale].sort((a, b) => a.level - b.level);
  const scaleFields = scale.map((entry) =>
    `<label>Niveau ${entry.level}<input type="number" min="1" max="10" step="0.1" data-grade-level="${entry.level}" value="${entry.grade}"></label>`
  ).join('');
  let preview;
  if (!report.visible) {
    preview = `
      <section class="card">
        <h3>Concept · verborgen</h3>
        <p>Dit overzicht is standaard verborgen. Zet het per leerling of per groep op beschikbaar om het rapport en de exports te tonen.</p>
        ${access.availableDate && access.availableDate > todayInput() ? `<p class="muted">De gekozen beschikbaarheidsdatum is ${escapeHtml(access.availableDate)}.</p>` : ''}
      </section>`;
  } else {
    const showLevels = report.form !== 'grade';
    const showGrades = report.form !== 'levels';
    const header = `<th>Leerlijn</th>${showLevels ? '<th>Niveau en beschrijving</th>' : ''}${showGrades ? '<th>Cijfer</th>' : ''}`;
    const rows = report.lines.filter((line) => line.latest).map((line) => `
      <tr>
        <td>${escapeHtml(line.lineName)}</td>
        ${showLevels ? `<td><span class="level-badge">${line.level}</span> ${escapeHtml(line.description)}</td>` : ''}
        ${showGrades ? `<td>${line.grade ?? '–'}</td>` : ''}
      </tr>`).join('');
    preview = `
      <section class="card report-preview" id="report-preview">
        <h2>Overzicht ${escapeHtml(studentName(student))}</h2>
        <p>${escapeHtml(group.name)} · gegenereerd op ${escapeHtml(report.generatedOn)}</p>
        ${showGrades && report.overallGrade !== null ? `<p class="report-grade">Rapportcijfer: ${report.overallGrade}</p>` : ''}
        ${rows ? `<div class="table-wrap"><table><thead><tr>${header}</tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted">Nog geen beoordelingen om te rapporteren.</p>'}
        <div class="row-actions no-print">
          <button type="button" id="print-report" class="primary">Afdrukken</button>
          <button type="button" id="report-csv" class="secondary">CSV export</button>
        </div>
      </section>`;
  }
  app.innerHTML = `
    <section class="card no-print">
      <h2>Rapporten voor leerlingen</h2>
      <div class="filters">
        <label>Groep<select id="report-group">${groupOptions(ui.reportGroupId)}</select></label>
        <label>Leerling<select id="report-student">${studentOptions(ui.reportStudentId, ui.reportGroupId)}</select></label>
      </div>
      <div class="form-grid">
        <label class="checkbox-label"><input type="checkbox" id="report-available" ${access.available ? 'checked' : ''}> Beschikbaar voor deze leerling</label>
        <label>Beschikbaar vanaf (optioneel)<input type="date" id="report-date" value="${escapeHtml(access.availableDate || '')}"></label>
        <label>Vorm<select id="report-form">
          <option value="grade" ${access.form === 'grade' ? 'selected' : ''}>Alleen cijfer</option>
          <option value="levels" ${access.form === 'levels' ? 'selected' : ''}>Alleen niveaus</option>
          <option value="both" ${access.form === 'both' ? 'selected' : ''}>Cijfer en niveaus</option>
        </select></label>
      </div>
      <div class="row-actions">
        <button type="button" id="save-visibility" class="primary">Instelling leerling opslaan</button>
        <button type="button" id="group-available" class="secondary">Hele groep beschikbaar</button>
        <button type="button" id="group-concept" class="secondary">Hele groep concept</button>
      </div>
      <p class="muted">Een instelling op leerlingniveau heeft voorrang op de groepsinstelling.</p>
    </section>
    <section class="card no-print">
      <details>
        <summary>Cijferomrekening en standaardvorm</summary>
        <div class="form-grid">${scaleFields}</div>
        <label>Standaardvorm<select id="report-default-form">
          <option value="grade" ${data.state.reportSettings.defaultForm === 'grade' ? 'selected' : ''}>Alleen cijfer</option>
          <option value="levels" ${data.state.reportSettings.defaultForm === 'levels' ? 'selected' : ''}>Alleen niveaus</option>
          <option value="both" ${data.state.reportSettings.defaultForm === 'both' ? 'selected' : ''}>Cijfer en niveaus</option>
        </select></label>
        <button type="button" id="save-report-settings" class="primary">Cijferinstellingen opslaan</button>
      </details>
    </section>
    ${preview}`;
  app.querySelector('#report-group').addEventListener('change', (event) => {
    ui.reportGroupId = event.target.value;
    ui.reportStudentId = studentsForGroup(ui.reportGroupId)[0]?.id || null;
    renderReports();
  });
  app.querySelector('#report-student').addEventListener('change', (event) => {
    ui.reportStudentId = event.target.value;
    renderReports();
  });
  app.querySelector('#save-visibility').addEventListener('click', async () => {
    try {
      await api('/api/reports/visibility', {
        method: 'PUT',
        body: JSON.stringify({
          targetType: 'student',
          targetId: student.id,
          available: app.querySelector('#report-available').checked,
          availableDate: app.querySelector('#report-date').value || null,
          form: app.querySelector('#report-form').value
        })
      });
      await refresh();
      showToast('Rapportinstelling opgeslagen.');
      renderReports();
    } catch (error) {
      showToast(error.message);
    }
  });
  const saveGroup = async (available) => {
    try {
      await api('/api/reports/visibility', {
        method: 'PUT',
        body: JSON.stringify({
          targetType: 'group',
          targetId: group.id,
          available,
          availableDate: app.querySelector('#report-date').value || null,
          form: app.querySelector('#report-form').value
        })
      });
      await refresh();
      showToast(available ? 'Groep op beschikbaar gezet.' : 'Groep op concept gezet.');
      renderReports();
    } catch (error) {
      showToast(error.message);
    }
  };
  app.querySelector('#group-available').addEventListener('click', () => saveGroup(true));
  app.querySelector('#group-concept').addEventListener('click', () => saveGroup(false));
  app.querySelector('#save-report-settings').addEventListener('click', async () => {
    const gradeScale = scale.map((entry) => ({
      level: entry.level,
      grade: Number(app.querySelector(`input[data-grade-level="${entry.level}"]`).value)
    }));
    try {
      await api('/api/reports/settings', {
        method: 'PUT',
        body: JSON.stringify({ gradeScale, defaultForm: app.querySelector('#report-default-form').value })
      });
      await refresh();
      showToast('Cijferinstellingen opgeslagen.');
      renderReports();
    } catch (error) {
      showToast(error.message);
    }
  });
  const printButton = app.querySelector('#print-report');
  if (printButton) printButton.addEventListener('click', () => window.print());
  const csvButton = app.querySelector('#report-csv');
  if (csvButton) csvButton.addEventListener('click', () => {
    window.location.href = `/api/reports/${encodeURIComponent(student.id)}/csv`;
  });
}

function renderImportExport() {
  app.innerHTML = `
    <section class="card">
      <h2>Leerlingen importeren</h2>
      <p>CSV-formaat: <code>voornaam;achternaam_initial</code>, bijvoorbeeld <code>Noah;J</code>. Een kopregel is optioneel. Komma is ook toegestaan.</p>
      <div class="filters">
        <label>Groep<select id="import-group">${groupOptions(ui.groupId)}</select></label>
        <label>CSV-bestand<input type="file" id="import-file" accept=".csv,text/csv"></label>
      </div>
      <button type="button" id="import-students" class="primary">Leerlingen importeren</button>
    </section>
    <section class="card">
      <h2>Beoordelingen exporteren</h2>
      <p>Exporteer alle assessments als CSV met schooljaar, groep, leerling, leerlijn, periode, niveau, datum en opmerking.</p>
      <button type="button" id="export-assessments" class="primary">Alle assessments als CSV</button>
    </section>`;
  app.querySelector('#import-group').addEventListener('change', (event) => {
    ui.groupId = event.target.value;
  });
  app.querySelector('#import-students').addEventListener('click', async () => {
    const file = app.querySelector('#import-file').files[0];
    if (!file) {
      showToast('Kies eerst een CSV-bestand.');
      return;
    }
    try {
      const csv = await file.text();
      const result = await api('/api/students/import', {
        method: 'POST',
        body: JSON.stringify({ groupId: ui.groupId, csv })
      });
      await refresh();
      showToast(`Geïmporteerd: ${result.imported}. Overgeslagen duplicaten: ${result.skipped}.${result.errors.length ? ` ${result.errors[0]}` : ''}`);
      renderImportExport();
    } catch (error) {
      showToast(error.message);
    }
  });
  app.querySelector('#export-assessments').addEventListener('click', () => {
    window.location.href = '/api/assessments/export';
  });
}

async function renderCurrentView() {
  renderNav();
  undoButton.hidden = currentView !== 'settings';
  logoutButton.hidden = false;
  app.innerHTML = '<p>Laden…</p>';
  try {
    if (currentView === 'groups') renderGroups();
    if (currentView === 'settings') renderFramework();
    if (currentView === 'group') renderGroupMenu();
    if (currentView === 'quick') renderQuickAssess();
    if (currentView === 'group-report') await renderGroupReport();
    if (currentView === 'student-report') renderStudentReport();
    if (currentView === 'student') await renderStudentDetail();
  } catch (error) {
    if (error.status === 401) {
      renderAuth(false);
      return;
    }
    app.innerHTML = `<div class="card error">${escapeHtml(error.message)}</div>`;
  }
}

async function init() {
  const initialView = location.hash.slice(1);
  if (views.some((view) => view.id === initialView)) currentView = initialView;
  undoButton.addEventListener('click', async () => {
    try {
      data = await api('/api/undo', { method: 'POST' });
      undoButton.disabled = !data.canUndo;
      ensureUi();
      showToast('Laatste wijziging hersteld.');
      await renderCurrentView();
    } catch (error) {
      showToast(error.message);
    }
  });
  window.addEventListener('hashchange', () => {
    const view = location.hash.slice(1);
    if (views.some((item) => item.id === view)) {
      currentView = view;
      renderCurrentView();
    }
  });
  logoutButton.addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      data = null;
      renderAuth(false);
    } catch (error) {
      showToast(error.message);
    }
  });
  try {
    await api('/api/auth/me');
    await refresh();
    startSync();
    await renderCurrentView();
  } catch (error) {
    if (error.status !== 401) throw error;
    const status = await api('/api/auth/status');
    renderAuth(status.setupRequired);
  }
}

init().catch((error) => {
  app.innerHTML = `<div class="card error">${escapeHtml(error.message)}</div>`;
});
