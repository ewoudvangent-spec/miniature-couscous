import { currentSchoolYear, todayIso } from './domain.js';

const names = {
  '4a': [
    ['Noah', 'J'], ['Luke', 'V'], ['Saar', 'M'], ['Finn', 'D'], ['Julia', 'B'],
    ['Sem', 'K'], ['Noor', 'H'], ['Bram', 'P'], ['Evi', 'S'], ['Daan', 'W']
  ],
  '5a': [
    ['Lucas', 'T'], ['Mila', 'R'], ['Thijs', 'C'], ['Anna', 'V'], ['Mats', 'L'],
    ['Fien', 'G'], ['Jesse', 'N'], ['Lotte', 'E'], ['Ruben', 'A'], ['Isa', 'O']
  ]
};

export function createSeedData() {
  const schoolYear = currentSchoolYear();
  const date = todayIso();
  const createdAt = new Date().toISOString();
  const groups = [
    { id: 'group-4a', name: '4a', build: '3/4', schoolYear },
    { id: 'group-5a', name: '5a', build: '5/6', schoolYear }
  ];
  const students = [];
  const assessments = [];
  for (const group of groups) {
    names[group.name].forEach(([firstName, lastInitial], index) => {
      const studentId = `student-${group.id}-${index + 1}`;
      students.push({ id: studentId, groupId: group.id, firstName, lastInitial });
      assessments.push({
        id: `${studentId}|balanceren|1|${schoolYear}`,
        studentId,
        learningLineId: 'balanceren',
        period: 1,
        schoolYear,
        level: (index % 5) + 1,
        date,
        note: '',
        createdAt,
        updatedAt: createdAt
      });
    });
  }
  return {
    groups,
    students,
    assessments,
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
