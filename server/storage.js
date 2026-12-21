import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSeedData } from './seed.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export class Storage {
  constructor(root, options = {}) {
    this.root = root;
    this.kaderFile = path.join(root, 'kader.json');
    this.dataFile = path.join(root, 'data', 'data.json');
    this.databaseFile = options.databaseFile || path.join(root, 'data', 'cousmetrics.sqlite');
    if (this.databaseFile !== ':memory:') {
      fs.mkdirSync(path.dirname(this.databaseFile), { recursive: true });
    }
    this.db = new DatabaseSync(this.databaseFile);
    this.db.exec('PRAGMA foreign_keys = ON');
    this.db.exec('PRAGMA busy_timeout = 5000');
    if (this.databaseFile !== ':memory:') this.db.exec('PRAGMA journal_mode = WAL');
    this.initializeSchema();
    this.load();
  }

  initializeSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS groups (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        build TEXT NOT NULL,
        school_year TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS students (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
        first_name TEXT NOT NULL,
        last_initial TEXT NOT NULL,
        FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS assessments (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL,
        learning_line_id TEXT NOT NULL,
        period INTEGER NOT NULL,
        school_year TEXT NOT NULL,
        level INTEGER NOT NULL,
        date TEXT NOT NULL,
        note TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS report_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        grade_scale_json TEXT NOT NULL,
        default_form TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS report_overrides (
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        available INTEGER NOT NULL,
        available_date TEXT,
        form TEXT NOT NULL,
        PRIMARY KEY (target_type, target_id)
      );
      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        snapshot_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);
  }

  load() {
    const kaderRow = this.db.prepare("SELECT value FROM app_meta WHERE key = 'kader'").get();
    this.kader = kaderRow
      ? JSON.parse(kaderRow.value)
      : JSON.parse(fs.readFileSync(this.kaderFile, 'utf8'));
    this.persistKader();
    const migrated = this.db.prepare("SELECT value FROM app_meta WHERE key = 'migrated'").get();
    if (!migrated) {
      this.data = fs.existsSync(this.dataFile)
        ? JSON.parse(fs.readFileSync(this.dataFile, 'utf8'))
        : createSeedData();
      this.persistData();
      this.db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('migrated', '1')").run();
    } else {
      this.data = this.readData();
    }
  }

  readData() {
    const groups = this.db.prepare('SELECT * FROM groups').all().map((row) => ({
      id: row.id,
      name: row.name,
      build: row.build,
      schoolYear: row.school_year
    }));
    const students = this.db.prepare('SELECT * FROM students').all().map((row) => ({
      id: row.id,
      groupId: row.group_id,
      firstName: row.first_name,
      lastInitial: row.last_initial
    }));
    const assessments = this.db.prepare('SELECT * FROM assessments').all().map((row) => ({
      id: row.id,
      studentId: row.student_id,
      learningLineId: row.learning_line_id,
      period: row.period,
      schoolYear: row.school_year,
      level: row.level,
      date: row.date,
      note: row.note,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }));
    const settings = this.db.prepare('SELECT * FROM report_settings WHERE id = 1').get();
    const overrides = this.db.prepare('SELECT * FROM report_overrides').all().map((row) => ({
      targetType: row.target_type,
      targetId: row.target_id,
      available: Boolean(row.available),
      availableDate: row.available_date,
      form: row.form
    }));
    return {
      groups,
      students,
      assessments,
      reportSettings: {
        gradeScale: settings ? JSON.parse(settings.grade_scale_json) : [],
        defaultForm: settings?.default_form || 'both',
        overrides
      }
    };
  }

  persistData() {
    this.db.exec('BEGIN');
    try {
      this.db.exec('DELETE FROM assessments; DELETE FROM students; DELETE FROM groups; DELETE FROM report_overrides; DELETE FROM report_settings;');
      const groupStatement = this.db.prepare('INSERT INTO groups (id, name, build, school_year) VALUES (?, ?, ?, ?)');
      for (const group of this.data.groups) groupStatement.run(group.id, group.name, group.build, group.schoolYear);
      const studentStatement = this.db.prepare('INSERT INTO students (id, group_id, first_name, last_initial) VALUES (?, ?, ?, ?)');
      for (const student of this.data.students) studentStatement.run(student.id, student.groupId, student.firstName, student.lastInitial);
      const assessmentStatement = this.db.prepare(`INSERT INTO assessments
        (id, student_id, learning_line_id, period, school_year, level, date, note, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const assessment of this.data.assessments) {
        assessmentStatement.run(
          assessment.id,
          assessment.studentId,
          assessment.learningLineId,
          assessment.period,
          assessment.schoolYear,
          assessment.level,
          assessment.date,
          assessment.note,
          assessment.createdAt,
          assessment.updatedAt
        );
      }
      const settings = this.data.reportSettings;
      this.db.prepare('INSERT INTO report_settings (id, grade_scale_json, default_form) VALUES (1, ?, ?)')
        .run(JSON.stringify(settings.gradeScale), settings.defaultForm);
      const overrideStatement = this.db.prepare(`INSERT INTO report_overrides
        (target_type, target_id, available, available_date, form) VALUES (?, ?, ?, ?, ?)`);
      for (const override of settings.overrides) {
        overrideStatement.run(
          override.targetType,
          override.targetId,
          override.available ? 1 : 0,
          override.availableDate,
          override.form
        );
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  persistKader() {
    this.db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('kader', ?)")
      .run(JSON.stringify(this.kader));
  }

  snapshot() {
    return { data: clone(this.data), kader: clone(this.kader) };
  }

  record(snapshot) {
    this.db.prepare('INSERT INTO history (snapshot_json) VALUES (?)').run(JSON.stringify(snapshot));
    this.db.prepare('DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT 20)').run();
  }

  updateData(mutator) {
    const snapshot = this.snapshot();
    mutator(this.data);
    this.record(snapshot);
    this.persistData();
  }

  updateKader(mutator) {
    const snapshot = this.snapshot();
    mutator(this.kader);
    this.record(snapshot);
    this.persistKader();
  }

  canUndo() {
    return this.db.prepare('SELECT COUNT(*) AS count FROM history').get().count > 0;
  }

  undo() {
    const row = this.db.prepare('SELECT id, snapshot_json FROM history ORDER BY id DESC LIMIT 1').get();
    if (!row) return false;
    const snapshot = JSON.parse(row.snapshot_json);
    this.db.prepare('DELETE FROM history WHERE id = ?').run(row.id);
    this.data = snapshot.data;
    this.kader = snapshot.kader;
    this.persistData();
    this.persistKader();
    return true;
  }

  close() {
    this.db.close();
  }
}
