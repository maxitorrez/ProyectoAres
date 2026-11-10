import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findTaskObserverDir } from '../src/core/plugin-locator.js';

let home;
const base = () => join(home, '.claude', 'plugins', 'cache', 'one-skill-to-rule-them-all', 'task-observer');
const addVersion = (v) => {
  const d = join(base(), v, 'scripts');
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'skill-load.sh'), '#!/bin/bash');
};

beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'ares-home-')); });

describe('findTaskObserverDir', () => {
  it('PL-01 devuelve la versión más nueva instalada (orden semántico)', () => {
    addVersion('3.9.0');
    addVersion('3.10.1');
    addVersion('3.2.0');
    expect(findTaskObserverDir(home)).toBe(join(base(), '3.10.1').replace(/\\/g, '/'));
  });

  it('PL-02 ignora carpetas sin scripts/skill-load.sh', () => {
    addVersion('3.9.0');
    mkdirSync(join(base(), '4.0.0'), { recursive: true });
    expect(findTaskObserverDir(home)).toMatch(/3\.9\.0$/);
  });

  it('PL-03 sin plugin instalado devuelve null', () => {
    expect(findTaskObserverDir(home)).toBeNull();
  });
});
