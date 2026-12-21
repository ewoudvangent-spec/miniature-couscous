import { getGroup, getLine, getStudent } from './domain.js';

function parseCsvLine(line, delimiter) {
  const cells = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === delimiter && !quoted) {
      cells.push(cell);
      cell = '';
    } else {
      cell += character;
    }
  }
  cells.push(cell);
  return cells;
}

export function parseStudentCsv(text) {
  const lines = String(text).split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return { students: [], errors: ['Het CSV-bestand is leeg.'] };
  const delimiter = lines[0].includes(';') ? ';' : ',';
  const rows = lines.map((line) => parseCsvLine(line, delimiter));
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const start = header[0] === 'voornaam' || header[0] === 'first name' ? 1 : 0;
  const students = [];
  const errors = [];
  for (let index = start; index < rows.length; index += 1) {
    const firstName = (rows[index][0] || '').trim();
    const lastInitial = (rows[index][1] || '').trim().replace('.', '').toUpperCase();
    if (!firstName && !lastInitial) continue;
    if (!firstName || !/^[A-Z]$/.test(lastInitial)) {
      errors.push(`Regel ${index + 1}: gebruik voornaam en één letter voor de achternaam.`);
      continue;
    }
    students.push({ firstName, lastInitial });
  }
  return { students, errors };
}

function escapeCell(value) {
  const text = String(value ?? '');
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(rows) {
  return `\uFEFF${rows.map((row) => row.map(escapeCell).join(';')).join('\r\n')}\r\n`;
}

export function assessmentsToCsv(state, kader) {
  const rows = [[
    'schooljaar', 'groep', 'leerling', 'leerlijn', 'periode', 'niveau', 'datum', 'opmerking'
  ]];
  const sorted = [...state.assessments].sort((a, b) =>
    a.schoolYear.localeCompare(b.schoolYear) || a.period - b.period || a.studentId.localeCompare(b.studentId)
  );
  for (const assessment of sorted) {
    const student = getStudent(state, assessment.studentId);
    const group = student ? getGroup(state, student.groupId) : null;
    const line = getLine(kader, assessment.learningLineId);
    if (!student || !group) continue;
    rows.push([
      assessment.schoolYear,
      group.name,
      `${student.firstName} ${student.lastInitial}.`,
      line?.name || assessment.learningLineId,
      assessment.period,
      assessment.level,
      assessment.date,
      assessment.note
    ]);
  }
  return toCsv(rows);
}

export function reportToCsv(report) {
  const rows = [['leerlijn', 'niveau', 'cijfer', 'beschrijving']];
  for (const line of report.lines) {
    if (!line.latest) continue;
    rows.push([line.lineName, line.level, line.grade ?? '', line.description]);
  }
  rows.push(['Totaal', '', report.overallGrade ?? '', '']);
  return toCsv(rows);
}
