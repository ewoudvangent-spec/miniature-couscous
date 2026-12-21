import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
import {
  countUsers,
  createSession,
  createUser,
  deleteSession,
  getSessionToken,
  getSessionUser,
  verifyUser
} from './auth.js';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const staticFiles = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/app.js', 'app.js'],
  ['/styles.css', 'styles.css']
]);
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8'
};

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function sessionCookie(token) {
  const secure = process.env.COUSMETRICS_SECURE_COOKIE === 'true' ? '; Secure' : '';
  return `cousmetrics_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 24 * 60 * 60}${secure}`;
}

function clearSessionCookie() {
  const secure = process.env.COUSMETRICS_SECURE_COOKIE === 'true' ? '; Secure' : '';
  return `cousmetrics_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}

function sendCsv(res, filename, csv) {
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store'
  });
  res.end(csv);
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 1_000_000) throw httpError(413, 'Het verzoek is te groot.');
  }
  if (!body) return {};
  try {
    return JSON.parse(body);
  } catch {
    throw httpError(400, 'Ongeldige JSON.');
  }
}

function bootstrap(storage) {
  return { kader: storage.kader, state: storage.data, canUndo: storage.canUndo() };
}

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET') throw httpError(405, 'Methode niet toegestaan.');
  const filename = staticFiles.get(pathname);
  if (!filename) throw httpError(404, 'Pagina niet gevonden.');
  const file = path.join(publicDir, filename);
  const content = fs.readFileSync(file);
  res.writeHead(200, {
    'Content-Type': contentTypes[path.extname(file)],
    'Cache-Control': 'no-store'
  });
  res.end(content);
}

function validateLineContent(kader, line, input) {
  const assignments = {};
  const levels = {};
  for (const build of kader.builds) {
    assignments[build] = String(input.assignments?.[build] || '');
    levels[build] = {};
    for (let level = 1; level <= 5; level += 1) {
      levels[build][String(level)] = String(input.levels?.[build]?.[level] || '');
    }
  }
  line.assignments = assignments;
  line.levels = levels;
}

function addStudentsToGroup(state, groupId, students) {
  let imported = 0;
  let skipped = 0;
  for (const student of students) {
    const duplicate = state.students.some((item) =>
      item.groupId === groupId &&
      item.firstName.toLowerCase() === student.firstName.toLowerCase() &&
      item.lastInitial === student.lastInitial
    );
    if (duplicate) {
      skipped += 1;
      continue;
    }
    const slug = `${student.firstName}-${student.lastInitial}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    state.students.push({
      id: `student-${groupId}-${slug}`,
      groupId,
      firstName: student.firstName,
      lastInitial: student.lastInitial
    });
    imported += 1;
  }
  return { imported, skipped };
}

async function handleApi(req, res, storage, url) {
  const { pathname } = url;
  const method = req.method;
  if (method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, { ok: true });
    return;
  }
  if (method === 'GET' && pathname === '/api/auth/status') {
    sendJson(res, 200, { setupRequired: countUsers(storage) === 0 });
    return;
  }
  if (method === 'POST' && pathname === '/api/auth/setup') {
    if (countUsers(storage) > 0) throw httpError(403, 'Het account is al aangemaakt.');
    const input = await readJson(req);
    const email = String(input.email || '').trim();
    const password = String(input.password || '');
    const name = String(input.name || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Vul een geldig e-mailadres in.');
    if (password.length < 8) throw httpError(400, 'Het wachtwoord moet minimaal 8 tekens zijn.');
    const user = createUser(storage, { email, password, name });
    const session = createSession(storage, user.id);
    res.setHeader('Set-Cookie', sessionCookie(session.token));
    sendJson(res, 201, { user });
    return;
  }
  if (method === 'POST' && pathname === '/api/auth/login') {
    const input = await readJson(req);
    const user = verifyUser(storage, String(input.email || ''), String(input.password || ''));
    if (!user) throw httpError(401, 'E-mailadres of wachtwoord is onjuist.');
    const session = createSession(storage, user.id);
    res.setHeader('Set-Cookie', sessionCookie(session.token));
    sendJson(res, 200, { user });
    return;
  }
  if (method === 'POST' && pathname === '/api/auth/logout') {
    deleteSession(storage, getSessionToken(req));
    res.setHeader('Set-Cookie', clearSessionCookie());
    sendJson(res, 200, { ok: true });
    return;
  }
  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = getSessionUser(storage, req);
    if (!user) throw httpError(401, 'Inloggen vereist.');
    sendJson(res, 200, { user });
    return;
  }
  if (!getSessionUser(storage, req)) throw httpError(401, 'Inloggen vereist.');
  if (method === 'GET' && pathname === '/api/bootstrap') {
    sendJson(res, 200, bootstrap(storage));
    return;
  }
  const groupDeleteMatch = pathname.match(/^\/api\/groups\/([^/]+)$/);
  if (method === 'DELETE' && groupDeleteMatch) {
    const groupId = decodeURIComponent(groupDeleteMatch[1]);
    if (!getGroup(storage.data, groupId)) throw httpError(404, 'Groep niet gevonden.');
    storage.updateData((state) => deleteGroup(state, groupId));
    sendJson(res, 200, { ok: true });
    return;
  }
  const groupReportMatch = pathname.match(/^\/api\/groups\/([^/]+)\/report$/);
  if (method === 'GET' && groupReportMatch) {
    const groupId = decodeURIComponent(groupReportMatch[1]);
    const selectedLineId = url.searchParams.get('line') || 'all';
    const report = buildGroupReport(storage.data, storage.kader, groupId, selectedLineId);
    if (!report) throw httpError(404, 'Groep of leerlijn niet gevonden.');
    sendJson(res, 200, report);
    return;
  }
  const studentProgressMatch = pathname.match(/^\/api\/students\/([^/]+)\/progress$/);
  if (method === 'GET' && studentProgressMatch) {
    const studentId = decodeURIComponent(studentProgressMatch[1]);
    const progress = buildStudentProgress(storage.data, storage.kader, studentId);
    if (!progress) throw httpError(404, 'Leerling niet gevonden.');
    sendJson(res, 200, progress);
    return;
  }
  const groupOverviewMatch = pathname.match(/^\/api\/groups\/([^/]+)\/overview$/);
  if (method === 'GET' && groupOverviewMatch) {
    const groupId = decodeURIComponent(groupOverviewMatch[1]);
    const period = Number(url.searchParams.get('period') || 1);
    if (!storage.kader.periods.includes(period)) throw httpError(400, 'Onbekende periode.');
    const overview = buildGroupOverview(storage.data, storage.kader, groupId, period);
    if (!overview) throw httpError(404, 'Groep niet gevonden.');
    sendJson(res, 200, overview);
    return;
  }
  if (method === 'POST' && pathname === '/api/undo') {
    if (!storage.undo()) throw httpError(400, 'Er is geen wijziging om te herstellen.');
    sendJson(res, 200, bootstrap(storage));
    return;
  }
  if (method === 'PUT' && pathname === '/api/assessments') {
    const input = await readJson(req);
    const student = getStudent(storage.data, input.studentId);
    if (!student) throw httpError(404, 'Leerling niet gevonden.');
    const line = getLine(storage.kader, input.learningLineId);
    if (!line || !getEnabledLines(storage.kader).some((item) => item.id === line.id)) {
      throw httpError(400, 'Leerlijn niet gevonden of uitgeschakeld.');
    }
    const period = Number(input.period);
    if (!getTrackedLineIds(storage.kader, period).includes(line.id)) {
      throw httpError(400, 'Deze leerlijn wordt in de gekozen periode niet gevolgd.');
    }
    storage.updateData((state) => saveAssessment(state, input));
    sendJson(res, 200, { ok: true, canUndo: true });
    return;
  }
  if (method === 'GET' && pathname === '/api/assessments/export') {
    sendCsv(res, 'cousmetrics-beoordelingen.csv', assessmentsToCsv(storage.data, storage.kader));
    return;
  }
  if (method === 'POST' && pathname === '/api/groups/import') {
    const input = await readJson(req);
    const name = String(input.name || '').trim();
    const build = String(input.build || '').trim();
    const schoolYear = String(input.schoolYear || '').trim();
    if (!name || !schoolYear) throw httpError(400, 'Groepnaam en schooljaar zijn verplicht.');
    if (!storage.kader.builds.includes(build)) throw httpError(400, 'Onbekende bouw.');
    let parsed = { students: [], errors: [] };
    if (input.csv && String(input.csv).trim()) {
      parsed = parseStudentCsv(input.csv);
      if (!parsed.students.length) {
        throw httpError(400, parsed.errors.join(' ') || 'Geen geldige leerlingen gevonden.');
      }
    }
    let result;
    storage.updateData((state) => {
      if (state.groups.some((group) => group.name.toLowerCase() === name.toLowerCase() && group.schoolYear === schoolYear)) {
        throw httpError(400, 'Deze groep bestaat al voor dit schooljaar.');
      }
      const slug = `${name}-${schoolYear}`.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'groep';
      const group = { id: `group-${slug}`, name, build, schoolYear };
      let counter = 2;
      while (getGroup(state, group.id)) {
        group.id = `group-${slug}-${counter}`;
        counter += 1;
      }
      state.groups.push(group);
      result = { groupId: group.id, ...addStudentsToGroup(state, group.id, parsed.students) };
    });
    sendJson(res, 200, { ok: true, ...result, errors: parsed.errors });
    return;
  }
  if (method === 'POST' && pathname === '/api/students/import') {
    const input = await readJson(req);
    if (!getGroup(storage.data, input.groupId)) throw httpError(404, 'Groep niet gevonden.');
    const parsed = parseStudentCsv(input.csv);
    if (!parsed.students.length) {
      throw httpError(400, parsed.errors.join(' ') || 'Geen geldige leerlingen gevonden.');
    }
    let result;
    storage.updateData((state) => {
      result = addStudentsToGroup(state, input.groupId, parsed.students);
    });
    sendJson(res, 200, { ok: true, ...result, errors: parsed.errors });
    return;
  }
  if (method === 'PUT' && pathname === '/api/kader/periods') {
    const input = await readJson(req);
    const period = Number(input.period);
    if (!storage.kader.periods.includes(period)) throw httpError(400, 'Onbekende periode.');
    const lineIds = [...new Set(input.learningLineIds || [])];
    if (lineIds.length < 2 || lineIds.length > 3) {
      throw httpError(400, 'Kies 2 of 3 leerlijnen per periode.');
    }
    const enabledIds = getEnabledLines(storage.kader).map((line) => line.id);
    if (lineIds.some((lineId) => !enabledIds.includes(lineId))) {
      throw httpError(400, 'Een gekozen leerlijn is uitgeschakeld.');
    }
    storage.updateKader((kader) => {
      kader.periodConfig[String(period)] = lineIds;
    });
    sendJson(res, 200, { ok: true });
    return;
  }
  const lineMatch = pathname.match(/^\/api\/kader\/lines\/([^/]+)$/);
  if (method === 'PUT' && lineMatch) {
    const lineId = decodeURIComponent(lineMatch[1]);
    const line = getLine(storage.kader, lineId);
    if (!line) throw httpError(404, 'Leerlijn niet gevonden.');
    const input = await readJson(req);
    storage.updateKader((kader) => validateLineContent(kader, getLine(kader, lineId), input));
    sendJson(res, 200, { ok: true });
    return;
  }
  if (method === 'PUT' && pathname === '/api/kader/flags') {
    const input = await readJson(req);
    const flags = input.flags || {};
    for (const [key, value] of Object.entries(flags)) {
      if (!(key in storage.kader.featureFlags) || typeof value !== 'boolean') {
        throw httpError(400, 'Ongeldige feature flag.');
      }
      if (value === false) {
        const line = storage.kader.learningLines.find((item) => item.flag === key);
        const used = line && Object.values(storage.kader.periodConfig).some((lineIds) => lineIds.includes(line.id));
        if (used) throw httpError(400, `Haal ${line.name} eerst uit alle periodes.`);
      }
    }
    storage.updateKader((kader) => {
      for (const [key, value] of Object.entries(flags)) kader.featureFlags[key] = value;
    });
    sendJson(res, 200, { ok: true });
    return;
  }
  if (method === 'PUT' && pathname === '/api/reports/settings') {
    const input = await readJson(req);
    if (!Array.isArray(input.gradeScale) || input.gradeScale.length !== 5) {
      throw httpError(400, 'De cijferschaal moet vijf niveaus bevatten.');
    }
    const gradeScale = input.gradeScale.map((entry, index) => ({
      level: index + 1,
      grade: Number(entry.grade)
    }));
    if (gradeScale.some((entry) => !Number.isFinite(entry.grade) || entry.grade < 1 || entry.grade > 10)) {
      throw httpError(400, 'Cijfers moeten tussen 1 en 10 liggen.');
    }
    if (!REPORT_FORMS.includes(input.defaultForm)) throw httpError(400, 'Onbekende rapportvorm.');
    storage.updateData((state) => {
      state.reportSettings.gradeScale = gradeScale;
      state.reportSettings.defaultForm = input.defaultForm;
    });
    sendJson(res, 200, { ok: true });
    return;
  }
  if (method === 'PUT' && pathname === '/api/reports/visibility') {
    const input = await readJson(req);
    const target = input.targetType === 'student'
      ? getStudent(storage.data, input.targetId)
      : input.targetType === 'group' ? getGroup(storage.data, input.targetId) : null;
    if (!target) throw httpError(404, 'Groep of leerling niet gevonden.');
    storage.updateData((state) => setReportOverride(state, input));
    sendJson(res, 200, { ok: true });
    return;
  }
  const reportMatch = pathname.match(/^\/api\/reports\/([^/]+)(\/csv)?$/);
  if (method === 'GET' && reportMatch) {
    const studentId = decodeURIComponent(reportMatch[1]);
    const report = buildReport(storage.data, storage.kader, studentId);
    if (!report) throw httpError(404, 'Leerling niet gevonden.');
    if (reportMatch[2]) {
      if (!report.visible) throw httpError(403, 'Dit rapport is nog niet beschikbaar.');
      sendCsv(res, `cousmetrics-rapport-${studentId}.csv`, reportToCsv(report));
    } else {
      sendJson(res, 200, report);
    }
    return;
  }
  throw httpError(404, 'API-route niet gevonden.');
}

export function createServer(storage) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, storage, url);
      } else {
        serveStatic(req, res, url.pathname);
      }
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (!error.statusCode) console.error(error);
      sendJson(res, error.statusCode || 500, { error: error.message || 'Interne fout.' });
    }
  });
}
