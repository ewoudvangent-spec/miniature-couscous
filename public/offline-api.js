import {
  REPORT_FORMS,
  buildGroupOverview,
  buildGroupReport,
  buildReport,
  buildStudentProgress,
  deleteGroup,
  getEnabledLines,
  getGroup,
  getLine,
  getStudent,
  getTrackedLineIds,
  saveAssessment,
  setReportOverride
} from './domain.js';
import { assessmentsToCsv, parseStudentCsv, reportToCsv } from './csv.js';
import { createSeedData } from './seed.js';

const DB_NAME = 'cousmetrics-offline';
const STORE = 'app';
let databasePromise;
let kader;
let state;
let history = [];
let ready = initialize();
let mutationQueue = Promise.resolve();

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function openDatabase() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return databasePromise;
}

async function getItem(key) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function setItem(key, value) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readwrite').objectStore(STORE).put(value, key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function initialize() {
  const [storedKader, storedState, storedHistory] = await Promise.all([
    getItem('kader'),
    getItem('state'),
    getItem('history')
  ]);
  if (storedKader && storedState) {
    kader = storedKader;
    state = storedState;
    history = storedHistory || [];
    return;
  }
  const [kaderResponse, dataResponse] = await Promise.all([
    fetch(new URL('./kader.json', import.meta.url)),
    fetch(new URL('./data.json', import.meta.url))
  ]);
  if (!kaderResponse.ok) throw new Error('Kader niet beschikbaar.');
  kader = await kaderResponse.json();
  state = dataResponse.ok ? await dataResponse.json() : createSeedData();
  history = [];
  await setItem('kader', kader);
  await setItem('state', state);
  await setItem('history', history);
}

function bootstrap() {
  return { kader: clone(kader), state: clone(state), canUndo: history.length > 0 };
}

function enqueue(callback) {
  const result = mutationQueue.then(callback);
  mutationQueue = result.catch(() => {});
  return result;
}

function mutateData(mutator) {
  return enqueue(async () => {
    const snapshot = { data: clone(state), kader: clone(kader) };
    mutator(state);
    history.push(snapshot);
    if (history.length > 20) history.shift();
    await setItem('state', state);
    await setItem('history', history);
  });
}

function mutateKader(mutator) {
  return enqueue(async () => {
    const snapshot = { data: clone(state), kader: clone(kader) };
    mutator(kader);
    history.push(snapshot);
    if (history.length > 20) history.shift();
    await setItem('kader', kader);
    await setItem('history', history);
  });
}

function undo() {
  return enqueue(async () => {
    if (!history.length) throw httpError(400, 'Er is geen wijziging om te herstellen.');
    const snapshot = history.pop();
    state = snapshot.data;
    kader = snapshot.kader;
    await setItem('state', state);
    await setItem('kader', kader);
    await setItem('history', history);
  });
}

function addStudentsToGroup(targetState, groupId, students) {
  let imported = 0;
  let skipped = 0;
  for (const student of students) {
    const duplicate = targetState.students.some((item) =>
      item.groupId === groupId &&
      item.firstName.toLowerCase() === student.firstName.toLowerCase() &&
      item.lastInitial === student.lastInitial
    );
    if (duplicate) {
      skipped += 1;
      continue;
    }
    const slug = `${student.firstName}-${student.lastInitial}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    targetState.students.push({
      id: `student-${groupId}-${slug}`,
      groupId,
      firstName: student.firstName,
      lastInitial: student.lastInitial
    });
    imported += 1;
  }
  return { imported, skipped };
}

function validateLineContent(targetKader, line, input) {
  const assignments = {};
  const levels = {};
  for (const build of targetKader.builds) {
    assignments[build] = String(input.assignments?.[build] || '');
    levels[build] = {};
    for (let level = 1; level <= 5; level += 1) {
      levels[build][String(level)] = String(input.levels?.[build]?.[level] || '');
    }
  }
  line.assignments = assignments;
  line.levels = levels;
}

export async function api(path, options = {}) {
  await ready;
  const method = options.method || 'GET';
  const url = new URL(path, 'http://offline.local');
  const { pathname } = url;
  const input = options.body ? JSON.parse(options.body) : {};
  if (method === 'GET' && pathname === '/api/health') return { ok: true };
  if (method === 'GET' && pathname === '/api/bootstrap') return bootstrap();
  if (method === 'POST' && pathname === '/api/undo') {
    await undo();
    return bootstrap();
  }
  if (method === 'PUT' && pathname === '/api/assessments') {
    const student = getStudent(state, input.studentId);
    if (!student) throw httpError(404, 'Leerling niet gevonden.');
    const line = getLine(kader, input.learningLineId);
    if (!line || !getEnabledLines(kader).some((item) => item.id === line.id)) {
      throw httpError(400, 'Leerlijn niet gevonden of uitgeschakeld.');
    }
    const period = Number(input.period);
    if (!getTrackedLineIds(kader, period).includes(line.id)) {
      throw httpError(400, 'Deze leerlijn wordt in de gekozen periode niet gevolgd.');
    }
    await mutateData((draft) => saveAssessment(draft, input));
    return { ok: true, canUndo: true };
  }
  if (method === 'GET' && pathname === '/api/assessments/export') {
    return { csv: assessmentsToCsv(state, kader) };
  }
  if (method === 'POST' && pathname === '/api/students/import') {
    if (!getGroup(state, input.groupId)) throw httpError(404, 'Groep niet gevonden.');
    const parsed = parseStudentCsv(input.csv);
    if (!parsed.students.length) throw httpError(400, parsed.errors.join(' ') || 'Geen geldige leerlingen gevonden.');
    let result;
    await mutateData((draft) => {
      result = addStudentsToGroup(draft, input.groupId, parsed.students);
    });
    return { ok: true, ...result, errors: parsed.errors };
  }
  if (method === 'POST' && pathname === '/api/groups/import') {
    const name = String(input.name || '').trim();
    const build = String(input.build || '').trim();
    const schoolYear = String(input.schoolYear || '').trim();
    if (!name || !schoolYear) throw httpError(400, 'Groepnaam en schooljaar zijn verplicht.');
    if (!kader.builds.includes(build)) throw httpError(400, 'Onbekende bouw.');
    let parsed = { students: [], errors: [] };
    if (input.csv && String(input.csv).trim()) {
      parsed = parseStudentCsv(input.csv);
      if (!parsed.students.length) throw httpError(400, parsed.errors.join(' ') || 'Geen geldige leerlingen gevonden.');
    }
    let result;
    await mutateData((draft) => {
      if (draft.groups.some((group) => group.name.toLowerCase() === name.toLowerCase() && group.schoolYear === schoolYear)) {
        throw httpError(400, 'Deze groep bestaat al voor dit schooljaar.');
      }
      const slug = `${name}-${schoolYear}`.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'groep';
      const group = { id: `group-${slug}`, name, build, schoolYear };
      let counter = 2;
      while (getGroup(draft, group.id)) {
        group.id = `group-${slug}-${counter}`;
        counter += 1;
      }
      draft.groups.push(group);
      result = { groupId: group.id, ...addStudentsToGroup(draft, group.id, parsed.students) };
    });
    return { ok: true, ...result, errors: parsed.errors };
  }
  const groupDeleteMatch = pathname.match(/^\/api\/groups\/([^/]+)$/);
  if (method === 'DELETE' && groupDeleteMatch) {
    const groupId = decodeURIComponent(groupDeleteMatch[1]);
    if (!getGroup(state, groupId)) throw httpError(404, 'Groep niet gevonden.');
    await mutateData((draft) => deleteGroup(draft, groupId));
    return { ok: true };
  }
  const groupReportMatch = pathname.match(/^\/api\/groups\/([^/]+)\/report$/);
  if (method === 'GET' && groupReportMatch) {
    const groupId = decodeURIComponent(groupReportMatch[1]);
    const selectedLineId = url.searchParams.get('line') || 'all';
    const report = buildGroupReport(state, kader, groupId, selectedLineId);
    if (!report) throw httpError(404, 'Groep of leerlijn niet gevonden.');
    return report;
  }
  const studentProgressMatch = pathname.match(/^\/api\/students\/([^/]+)\/progress$/);
  if (method === 'GET' && studentProgressMatch) {
    const studentId = decodeURIComponent(studentProgressMatch[1]);
    const progress = buildStudentProgress(state, kader, studentId);
    if (!progress) throw httpError(404, 'Leerling niet gevonden.');
    return progress;
  }
  const groupOverviewMatch = pathname.match(/^\/api\/groups\/([^/]+)\/overview$/);
  if (method === 'GET' && groupOverviewMatch) {
    const groupId = decodeURIComponent(groupOverviewMatch[1]);
    const period = Number(url.searchParams.get('period') || 1);
    if (!kader.periods.includes(period)) throw httpError(400, 'Onbekende periode.');
    const overview = buildGroupOverview(state, kader, groupId, period);
    if (!overview) throw httpError(404, 'Groep niet gevonden.');
    return overview;
  }
  if (method === 'PUT' && pathname === '/api/kader/periods') {
    const period = Number(input.period);
    if (!kader.periods.includes(period)) throw httpError(400, 'Onbekende periode.');
    const lineIds = [...new Set(input.learningLineIds || [])];
    if (lineIds.length < 2 || lineIds.length > 3) throw httpError(400, 'Kies 2 of 3 leerlijnen per periode.');
    const enabledIds = getEnabledLines(kader).map((line) => line.id);
    if (lineIds.some((lineId) => !enabledIds.includes(lineId))) throw httpError(400, 'Een gekozen leerlijn is uitgeschakeld.');
    await mutateKader((draft) => {
      draft.periodConfig[String(period)] = lineIds;
    });
    return { ok: true };
  }
  const lineMatch = pathname.match(/^\/api\/kader\/lines\/([^/]+)$/);
  if (method === 'PUT' && lineMatch) {
    const lineId = decodeURIComponent(lineMatch[1]);
    if (!getLine(kader, lineId)) throw httpError(404, 'Leerlijn niet gevonden.');
    await mutateKader((draft) => validateLineContent(draft, getLine(draft, lineId), input));
    return { ok: true };
  }
  if (method === 'PUT' && pathname === '/api/kader/flags') {
    const flags = input.flags || {};
    for (const [key, value] of Object.entries(flags)) {
      if (!(key in kader.featureFlags) || typeof value !== 'boolean') throw httpError(400, 'Ongeldige feature flag.');
      if (value === false) {
        const line = kader.learningLines.find((item) => item.flag === key);
        const used = line && Object.values(kader.periodConfig).some((lineIds) => lineIds.includes(line.id));
        if (used) throw httpError(400, `Haal ${line.name} eerst uit alle periodes.`);
      }
    }
    await mutateKader((draft) => {
      for (const [key, value] of Object.entries(flags)) draft.featureFlags[key] = value;
    });
    return { ok: true };
  }
  if (method === 'PUT' && pathname === '/api/reports/settings') {
    if (!Array.isArray(input.gradeScale) || input.gradeScale.length !== 5) throw httpError(400, 'De cijferschaal moet vijf niveaus bevatten.');
    const gradeScale = input.gradeScale.map((entry, index) => ({ level: index + 1, grade: Number(entry.grade) }));
    if (gradeScale.some((entry) => !Number.isFinite(entry.grade) || entry.grade < 1 || entry.grade > 10)) {
      throw httpError(400, 'Cijfers moeten tussen 1 en 10 liggen.');
    }
    if (!REPORT_FORMS.includes(input.defaultForm)) throw httpError(400, 'Onbekende rapportvorm.');
    await mutateData((draft) => {
      draft.reportSettings.gradeScale = gradeScale;
      draft.reportSettings.defaultForm = input.defaultForm;
    });
    return { ok: true };
  }
  if (method === 'PUT' && pathname === '/api/reports/visibility') {
    const target = input.targetType === 'student'
      ? getStudent(state, input.targetId)
      : input.targetType === 'group' ? getGroup(state, input.targetId) : null;
    if (!target) throw httpError(404, 'Groep of leerling niet gevonden.');
    await mutateData((draft) => setReportOverride(draft, input));
    return { ok: true };
  }
  const reportMatch = pathname.match(/^\/api\/reports\/([^/]+)(\/csv)?$/);
  if (method === 'GET' && reportMatch) {
    const studentId = decodeURIComponent(reportMatch[1]);
    const report = buildReport(state, kader, studentId);
    if (!report) throw httpError(404, 'Leerling niet gevonden.');
    if (reportMatch[2]) {
      if (!report.visible) throw httpError(403, 'Dit rapport is nog niet beschikbaar.');
      return { csv: reportToCsv(report) };
    }
    return report;
  }
  throw httpError(404, 'Offline route niet gevonden.');
}

function download(filename, csv) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function downloadAssessmentsCsv() {
  await ready;
  download('cousmetrics-beoordelingen.csv', assessmentsToCsv(state, kader));
}

export async function downloadReportCsv(studentId) {
  await ready;
  const report = buildReport(state, kader, studentId);
  if (!report || !report.visible) throw httpError(403, 'Dit rapport is nog niet beschikbaar.');
  download(`cousmetrics-rapport-${studentId}.csv`, reportToCsv(report));
}
