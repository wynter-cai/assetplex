import { describe, it, expect } from 'vitest';
import { settingsSectionFromHash } from './settings-hash';

const IDS = ['basic', 'version', 'privacy'];

describe('settingsSectionFromHash 深链解析', () => {
  it('认两种写法：带 settings- 前缀与裸 id', () => {
    expect(settingsSectionFromHash('#settings-version', IDS)).toBe('version');
    expect(settingsSectionFromHash('#version', IDS)).toBe('version');
  });

  it('认不出就不跳，不猜分组', () => {
    expect(settingsSectionFromHash('', IDS)).toBeNull();
    expect(settingsSectionFromHash('#', IDS)).toBeNull();
    expect(settingsSectionFromHash('#settings-unknown', IDS)).toBeNull();
  });
});
