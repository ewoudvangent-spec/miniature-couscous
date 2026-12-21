export const REPORT_FORMS = ['grade', 'levels', 'both'];

export function currentSchoolYear(date = new Date()) {
  const year = date.getFullYear();
  const startYear = date.getMonth() >= 7 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
}

export function todayIso(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function getEnabledLines(kader) {
  return kader.learningLines.filter((line) => !line.flag || kader.featureFlags?.[line.flag] === true);
}

export function getLine(kader, lineId) {
  return kader.learningLines.find((line) => line.id === lineId) || null;
}

export function getTrackedLineIds(kader, period) {
  return [...(kader.periodConfig[String(period)] || [])];
}

export function getGroup(state, groupId) {
  return state.groups.find((group) => group.id === groupId) || null;
}

export function getStudent(state, studentId) {
  return state.students.find((student) => student.id === studentId) || null;
}

export function getStudentsForGroup(state, groupId) {
  return state.students.filter((student) => student.groupId === groupId);
}

export function deleteGroup(state, groupId) {
  const group = getGroup(state, groupId);
  if (!group) return false;
  const studentIds = new Set(getStudentsForGroup(state, groupId).map((student) => student.id));
  state.groups = state.groups.filter((item) => item.id !== groupId);
  state.students = state.students.filter((student) => student.groupId !== groupId);
  state.assessments = state.assessments.filter((assessment) => !studentIds.has(assessment.studentId));
  state.reportSettings.overrides = state.reportSettings.overrides.filter((override) =>
    !(override.targetType === 'group' && override.targetId === groupId) &&
    !(override.targetType === 'student' && studentIds.has(override.targetId))
  );
  return true;
}

export function getLevelDescription(line, build, level) {
  return line?.levels?.[build]?.[String(level)] || '';
}

export function getAssessmentsForStudent(state, studentId) {
  return state.assessments
    .filter((assessment) => assessment.studentId === studentId)
    .sort((a, b) => {
      const schoolYearCompare = a.schoolYear.localeCompare(b.schoolYear);
      if (schoolYearCompare !== 0) return schoolYearCompare;
      const periodCompare = a.period - b.period;
      if (periodCompare !== 0) return periodCompare;
      const dateCompare = a.date.localeCompare(b.date);
      if (dateCompare !== 0) return dateCompare;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
}

export function getLatestAssessment(state, { studentId, learningLineId, period, schoolYear }) {
  const matches = state.assessments.filter((assessment) =>
    assessment.studentId === studentId &&
    assessment.learningLineId === learningLineId &&
    assessment.period === Number(period) &&
    assessment.schoolYear === schoolYear
  );
  matches.sort((a, b) => {
    const dateCompare = a.date.localeCompare(b.date);
    if (dateCompare !== 0) return dateCompare;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
  return matches.at(-1) || null;
}

function average(values) {
  const valid = values.filter((value) => Number.isFinite(value));
  if (!valid.length) return null;
  return Math.round((valid.reduce((sum, value) => sum + value, 0) / valid.length) * 10) / 10;
}

export function buildGroupOverview(state, kader, groupId, period) {
  const group = getGroup(state, groupId);
  if (!group) return null;
  const enabledIds = getEnabledLines(kader).map((line) => line.id);
  const lines = getTrackedLineIds(kader, period)
    .map((lineId) => getLine(kader, lineId))
    .filter((line) => line && enabledIds.includes(line.id));
  const students = getStudentsForGroup(state, groupId);
  const lineOverview = lines.map((line) => {
    const levels = students.map((student) =>
      getLatestAssessment(state, {
        studentId: student.id,
        learningLineId: line.id,
        period,
        schoolYear: group.schoolYear
      })?.level
    );
    return { lineId: line.id, lineName: line.name, average: average(levels) };
  });
  const studentOverview = students.map((student) => {
    const levels = lines.map((line) => {
      const assessment = getLatestAssessment(state, {
        studentId: student.id,
        learningLineId: line.id,
        period,
        schoolYear: group.schoolYear
      });
      const classAverage = lineOverview.find((item) => item.lineId === line.id).average;
      const level = assessment?.level ?? null;
      return {
        lineId: line.id,
        level,
        classAverage,
        difference: level !== null && classAverage !== null
          ? Math.round((level - classAverage) * 10) / 10
          : null
      };
    });
    return {
      studentId: student.id,
      levels,
      average: average(levels.map((item) => item.level))
    };
  });
  return {
    group,
    period: Number(period),
    lines: lineOverview,
    students: studentOverview,
    classAverage: average(lineOverview.map((line) => line.average))
  };
}

function getReportLines(kader) {
  const tracked = new Set(Object.values(kader.periodConfig).flat());
  return getEnabledLines(kader).filter((line) => tracked.has(line.id));
}

export function buildGroupReport(state, kader, groupId, selectedLineId = 'all') {
  const group = getGroup(state, groupId);
  if (!group) return null;
  const students = getStudentsForGroup(state, groupId);
  const lines = getReportLines(kader).map((line) => {
    const studentAverages = students.map((student) => {
      const assessments = getAssessmentsForStudent(state, student.id).filter((assessment) =>
        assessment.learningLineId === line.id && assessment.schoolYear === group.schoolYear
      );
      return average(assessments.map((assessment) => assessment.level));
    });
    return {
      lineId: line.id,
      lineName: line.name,
      average: average(studentAverages),
      studentAverages
    };
  });
  if (selectedLineId !== 'all' && !lines.some((line) => line.lineId === selectedLineId)) return null;
  const selectedLines = selectedLineId === 'all'
    ? lines
    : lines.filter((line) => line.lineId === selectedLineId);
  const studentReports = students.map((student, index) => ({
    studentId: student.id,
    score: average(selectedLines.map((line) => line.studentAverages[index]))
  }));
  const selectedLine = lines.find((line) => line.lineId === selectedLineId);
  return {
    group,
    selectedLineId,
    selectedLineName: selectedLineId === 'all' ? 'Alle leerlijnen' : selectedLine.lineName,
    lines: lines.map((line) => ({
      lineId: line.lineId,
      lineName: line.lineName,
      average: line.average
    })),
    students: studentReports,
    classAverage: average(studentReports.map((student) => student.score))
  };
}

export function buildStudentProgress(state, kader, studentId) {
  const student = getStudent(state, studentId);
  if (!student) return null;
  const group = getGroup(state, student.groupId);
  const lines = getReportLines(kader).map((line) => {
    const periods = [1, 2, 3, 4].map((period) => {
      const assessment = getLatestAssessment(state, {
        studentId: student.id,
        learningLineId: line.id,
        period,
        schoolYear: group.schoolYear
      });
      return { period, level: assessment?.level ?? null };
    });
    return {
      lineId: line.id,
      lineName: line.name,
      periods,
      average: average(periods.map((period) => period.level))
    };
  });
  return {
    student,
    group,
    lines,
    overallAverage: average(lines.flatMap((line) => line.periods.map((period) => period.level)))
  };
}

export function saveAssessment(state, input) {
  const level = Number(input.level);
  if (!Number.isInteger(level) || level < 1 || level > 5) {
    throw new Error('Niveau moet een geheel getal van 1 tot en met 5 zijn.');
  }
  if (!getStudent(state, input.studentId)) {
    throw new Error('Leerling niet gevonden.');
  }
  const period = Number(input.period);
  if (!Number.isInteger(period) || period < 1 || period > 4) {
    throw new Error('Periode moet 1 tot en met 4 zijn.');
  }
  const schoolYear = String(input.schoolYear || '').trim();
  if (!schoolYear) {
    throw new Error('Schooljaar is verplicht.');
  }
  const assessment = {
    id: `${input.studentId}|${input.learningLineId}|${period}|${schoolYear}`,
    studentId: input.studentId,
    learningLineId: input.learningLineId,
    period,
    schoolYear,
    level,
    date: String(input.date || todayIso()).slice(0, 10),
    note: String(input.note || '').trim(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  const index = state.assessments.findIndex((item) => item.id === assessment.id);
  if (index === -1) {
    state.assessments.push(assessment);
  } else {
    assessment.createdAt = state.assessments[index].createdAt;
    state.assessments[index] = assessment;
  }
  return assessment;
}

export function levelToGrade(level, scale) {
  if (!Array.isArray(scale)) return null;
  const entry = scale.find((item) => Number(item.level) === Number(level));
  if (!entry || entry.grade === '' || entry.grade === null || entry.grade === undefined) return null;
  const grade = Number(entry.grade);
  return Number.isFinite(grade) ? grade : null;
}

export function getReportOverride(state, student) {
  const overrides = state.reportSettings?.overrides || [];
  return overrides.find((override) => override.targetType === 'student' && override.targetId === student.id) ||
    overrides.find((override) => override.targetType === 'group' && override.targetId === student.groupId) ||
    null;
}

export function getReportAccess(state, student, today = todayIso()) {
  const override = getReportOverride(state, student);
  const available = override?.available === true;
  const availableDate = override?.availableDate || null;
  const visible = available && (!availableDate || availableDate <= today);
  return {
    visible,
    available,
    availableDate,
    form: override?.form || state.reportSettings?.defaultForm || 'both',
    isStudentOverride: override?.targetType === 'student'
  };
}

export function setReportOverride(state, input) {
  if (!['student', 'group'].includes(input.targetType)) {
    throw new Error('Doel moet student of group zijn.');
  }
  if (!input.targetId) {
    throw new Error('Doel is verplicht.');
  }
  if (input.form && !REPORT_FORMS.includes(input.form)) {
    throw new Error('Onbekende rapportvorm.');
  }
  const overrides = state.reportSettings.overrides;
  const index = overrides.findIndex((override) =>
    override.targetType === input.targetType && override.targetId === input.targetId
  );
  const override = {
    targetType: input.targetType,
    targetId: input.targetId,
    available: input.available === true,
    availableDate: input.availableDate ? String(input.availableDate).slice(0, 10) : null,
    form: input.form || state.reportSettings.defaultForm || 'both'
  };
  if (index === -1) {
    overrides.push(override);
  } else {
    overrides[index] = override;
  }
  return override;
}

export function buildReport(state, kader, studentId, today = todayIso()) {
  const student = getStudent(state, studentId);
  if (!student) return null;
  const access = getReportAccess(state, student, today);
  if (!access.visible) return { visible: false };
  const group = getGroup(state, student.groupId);
  const scale = state.reportSettings.gradeScale;
  const lines = getEnabledLines(kader).map((line) => {
    const assessments = getAssessmentsForStudent(state, student.id)
      .filter((assessment) => assessment.learningLineId === line.id);
    const latest = assessments.at(-1) || null;
    const level = latest?.level || null;
    return {
      lineId: line.id,
      lineName: line.name,
      assessments,
      latest,
      level,
      description: level ? getLevelDescription(line, group.build, level) : '',
      grade: level ? levelToGrade(level, scale) : null
    };
  });
  const grades = lines.map((line) => line.grade).filter((grade) => grade !== null);
  const overallGrade = grades.length
    ? Math.round((grades.reduce((sum, grade) => sum + grade, 0) / grades.length) * 10) / 10
    : null;
  return {
    visible: true,
    student,
    group,
    form: access.form,
    overallGrade,
    lines,
    generatedOn: today
  };
}
