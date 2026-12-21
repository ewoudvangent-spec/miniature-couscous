import fs from 'node:fs';
import path from 'node:path';
import { createSeedData } from './seed.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function writeJson(file, value) {
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, file);
}

export class Storage {
  constructor(root) {
    this.kaderFile = path.join(root, 'kader.json');
    this.dataFile = path.join(root, 'data', 'data.json');
    this.historyFile = path.join(root, 'data', 'history.json');
    fs.mkdirSync(path.dirname(this.dataFile), { recursive: true });
    this.kader = JSON.parse(fs.readFileSync(this.kaderFile, 'utf8'));
    if (fs.existsSync(this.dataFile)) {
      this.data = JSON.parse(fs.readFileSync(this.dataFile, 'utf8'));
    } else {
      this.data = createSeedData();
      writeJson(this.dataFile, this.data);
    }
    this.history = fs.existsSync(this.historyFile)
      ? JSON.parse(fs.readFileSync(this.historyFile, 'utf8'))
      : [];
  }

  snapshot() {
    return { data: clone(this.data), kader: clone(this.kader) };
  }

  record(snapshot) {
    this.history.push(snapshot);
    if (this.history.length > 20) this.history.shift();
    writeJson(this.historyFile, this.history);
  }

  updateData(mutator) {
    const snapshot = this.snapshot();
    mutator(this.data);
    this.record(snapshot);
    writeJson(this.dataFile, this.data);
  }

  updateKader(mutator) {
    const snapshot = this.snapshot();
    mutator(this.kader);
    this.record(snapshot);
    writeJson(this.kaderFile, this.kader);
  }

  canUndo() {
    return this.history.length > 0;
  }

  undo() {
    const snapshot = this.history.pop();
    if (!snapshot) return false;
    this.data = snapshot.data;
    this.kader = snapshot.kader;
    writeJson(this.dataFile, this.data);
    writeJson(this.kaderFile, this.kader);
    writeJson(this.historyFile, this.history);
    return true;
  }
}
