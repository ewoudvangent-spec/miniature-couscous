import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGroupOverview, buildGroupReport, buildReport, buildStudentProgress, deleteGroup, levelToGrade, setReportOverride } from '../server/domain.js';

function createState() {
  return {
    groups: [{ id: 'group-1', name: '5a', build: '5/6', schoolYear: '2025-2026' }],
    students: [{ id: 'student-1', groupId: 'group-1', firstName: 'Test', lastInitial: 'T' }],
    assessments: [{
      id: 'student-1|balanceren|1|2025-2026',
      studentId: 'student-1',
      learningLineId: 'balanceren',
      period: 1,
      schoolYear: '2025-2026',
      level: 3,
      date: '2025-09-01',
      note: '',
      createdAt: '2025-09-01T10:00:00.000Z',
      updatedAt: '2025-09-01T10:00:00.000Z'
    }],
    reportSettings: {
      gradeScale: [
        { level: 1, grade: 5 },
        { level: 2, grade: 6 },
        { level: 3, grade: 7 },
        { level: 4, grade: 8 },
        { level: 5, grade: 9 }
      ],
      defaultForm: 'both',
      overrides: []
    }
  };
}

const kader = {
  builds: ['3/4', '5/6', '7/8'],
  featureFlags: {},
  learningLines: [{
    id: 'balanceren',
    name: 'Balanceren',
    assignments: { '5/6': 'Opdracht' },
    levels: {
      '5/6': {
        1: 'Niveau een',
        2: 'Niveau twee',
        3: 'Niveau drie',
        4: 'Niveau vier',
        5: 'Niveau vijf'
      }
    }
  }]
};

test('levelToGrade gebruikt de instelbare omrekening', () => {
  const scale = [
    { level: 1, grade: 4.5 },
    { level: 2, grade: 5.5 },
    { level: 3, grade: 6.5 }
  ];
  assert.equal(levelToGrade(3, scale), 6.5);
  assert.equal(levelToGrade(5, scale), null);
});

test('een rapport blijft standaard verborgen', () => {
  const state = createState();
  const report = buildReport(state, kader, 'student-1', '2025-09-15');
  assert.equal(report.visible, false);
  assert.equal(report.lines, undefined);
});

test('een rapport wordt zichtbaar nadat de docent het beschikbaar zet', () => {
  const state = createState();
  setReportOverride(state, {
    targetType: 'student',
    targetId: 'student-1',
    available: true,
    availableDate: null,
    form: 'both'
  });
  const report = buildReport(state, kader, 'student-1', '2025-09-15');
  assert.equal(report.visible, true);
  assert.equal(report.overallGrade, 7);
  assert.equal(report.lines[0].description, 'Niveau drie');
});

test('een toekomstige beschikbaarheidsdatum houdt het rapport verborgen', () => {
  const state = createState();
  setReportOverride(state, {
    targetType: 'group',
    targetId: 'group-1',
    available: true,
    availableDate: '2025-10-01',
    form: 'levels'
  });
  assert.equal(buildReport(state, kader, 'student-1', '2025-09-15').visible, false);
  assert.equal(buildReport(state, kader, 'student-1', '2025-10-01').visible, true);
});

test('het groepsoverzicht berekent gemiddelden en verschillen', () => {
  const state = createState();
  state.assessments[0].level = 5;
  state.students.push({ id: 'student-2', groupId: 'group-1', firstName: 'Test', lastInitial: 'T' });
  const makeAssessment = (studentId, learningLineId, level) => ({
    id: `${studentId}|${learningLineId}|1|2025-2026`,
    studentId,
    learningLineId,
    period: 1,
    schoolYear: '2025-2026',
    level,
    date: '2025-09-01',
    note: '',
    createdAt: '2025-09-01T10:00:00.000Z',
    updatedAt: '2025-09-01T10:00:00.000Z'
  });
  state.assessments.push(
    makeAssessment('student-1', 'lijnbal', 3),
    makeAssessment('student-2', 'balanceren', 3),
    makeAssessment('student-2', 'lijnbal', 1)
  );
  const overviewKader = {
    periodConfig: { 1: ['balanceren', 'lijnbal'] },
    featureFlags: {},
    learningLines: [
      { id: 'balanceren', name: 'Balanceren' },
      { id: 'lijnbal', name: 'Lijnbal' }
    ]
  };
  const overview = buildGroupOverview(state, overviewKader, 'group-1', 1);
  assert.equal(overview.lines[0].average, 4);
  assert.equal(overview.lines[1].average, 2);
  assert.equal(overview.classAverage, 3);
  assert.equal(overview.students[0].average, 4);
  assert.equal(overview.students[0].levels[0].difference, 1);
  assert.equal(overview.students[1].levels[0].difference, -1);
});

test('groeps- en leerlingenrapporten berekenen scores en gemiddelden', () => {
  const state = createState();
  state.assessments[0].level = 4;
  state.students.push({ id: 'student-2', groupId: 'group-1', firstName: 'Test', lastInitial: 'T' });
  const makeAssessment = (studentId, learningLineId, period, level) => ({
    id: `${studentId}|${learningLineId}|${period}|2025-2026`,
    studentId,
    learningLineId,
    period,
    schoolYear: '2025-2026',
    level,
    date: '2025-09-01',
    note: '',
    createdAt: '2025-09-01T10:00:00.000Z',
    updatedAt: '2025-09-01T10:00:00.000Z'
  });
  state.assessments.push(
    makeAssessment('student-1', 'balanceren', 2, 2),
    makeAssessment('student-2', 'balanceren', 1, 2)
  );
  const reportKader = {
    periodConfig: { 1: ['balanceren'], 2: ['balanceren'] },
    featureFlags: {},
    learningLines: [{ id: 'balanceren', name: 'Balanceren' }]
  };
  const groupReport = buildGroupReport(state, reportKader, 'group-1');
  assert.equal(groupReport.students[0].score, 3);
  assert.equal(groupReport.students[1].score, 2);
  assert.equal(groupReport.classAverage, 2.5);
  const progress = buildStudentProgress(state, reportKader, 'student-1');
  assert.deepEqual(progress.lines[0].periods.map((period) => period.level), [4, 2, null, null]);
  assert.equal(progress.lines[0].average, 3);
  assert.equal(progress.overallAverage, 3);
});

test('een groep verwijderen haalt gekoppelde gegevens weg', () => {
  const state = createState();
  state.groups.push({ id: 'group-2', name: '6b', build: '5/6', schoolYear: '2025-2026' });
  state.students.push({ id: 'student-2', groupId: 'group-2', firstName: 'Blijft', lastInitial: 'B' });
  state.assessments.push({ ...state.assessments[0], id: 'student-2|balanceren|1|2025-2026', studentId: 'student-2' });
  state.reportSettings.overrides.push(
    { targetType: 'group', targetId: 'group-1' },
    { targetType: 'student', targetId: 'student-1' },
    { targetType: 'group', targetId: 'group-2' },
    { targetType: 'student', targetId: 'student-2' }
  );
  assert.equal(deleteGroup(state, 'group-1'), true);
  assert.equal(state.groups.length, 1);
  assert.equal(state.groups[0].id, 'group-2');
  assert.equal(state.students.length, 1);
  assert.equal(state.students[0].id, 'student-2');
  assert.equal(state.assessments.length, 1);
  assert.equal(state.assessments[0].studentId, 'student-2');
  assert.deepEqual(state.reportSettings.overrides.map((override) => override.targetId), ['group-2', 'student-2']);
  assert.equal(deleteGroup(state, 'group-1'), false);
});
