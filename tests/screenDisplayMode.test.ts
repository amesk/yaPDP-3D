import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isTerminalTextOverlayOpen,
  KeyValueStorage,
  loadScreenDisplayMode,
  nextScreenDisplayMode,
  saveScreenDisplayMode,
  screenDisplayModeKey,
} from '../src/state/screenDisplayMode';

class MemoryStorage implements KeyValueStorage {
  private readonly map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

test('screen display mode defaults to CRT and toggles between text and CRT', () => {
  const storage = new MemoryStorage();
  assert.equal(loadScreenDisplayMode('vt52', storage), 'crt');
  assert.equal(nextScreenDisplayMode('crt'), 'text');
  assert.equal(nextScreenDisplayMode('text'), 'crt');
});

test('screen display mode is persisted per terminal', () => {
  const storage = new MemoryStorage();
  saveScreenDisplayMode('vt52', 'text', storage);
  saveScreenDisplayMode('vt100', 'crt', storage);
  saveScreenDisplayMode('ie15', 'text', storage);

  assert.notEqual(screenDisplayModeKey('vt52'), screenDisplayModeKey('vt100'));
  assert.notEqual(screenDisplayModeKey('ie15'), screenDisplayModeKey('vt100'));
  assert.equal(loadScreenDisplayMode('vt52', storage), 'text');
  assert.equal(loadScreenDisplayMode('vt100', storage), 'crt');
  assert.equal(loadScreenDisplayMode('ie15', storage), 'text');
});

test('unknown stored values fall back to CRT and missing storage never throws', () => {
  const storage = new MemoryStorage();
  storage.setItem(screenDisplayModeKey('vt100'), 'bogus');

  assert.equal(loadScreenDisplayMode('vt100', storage), 'crt');
  assert.equal(loadScreenDisplayMode('vt52', null), 'crt');
  assert.doesNotThrow(() => saveScreenDisplayMode('vt52', 'text', null));
});

test('flat text overlay opens on the terminal screen view only, never on the keyboard or overview view', () => {
  assert.equal(isTerminalTextOverlayOpen('vt52.screen', 'vt52', 'text'), true);
  assert.equal(isTerminalTextOverlayOpen('vt100.screen', 'vt100', 'text'), true);
  assert.equal(isTerminalTextOverlayOpen('ie15.screen', 'ie15', 'text'), true);
  assert.equal(isTerminalTextOverlayOpen('vt52.keyboard', 'vt52', 'text'), false);
  assert.equal(isTerminalTextOverlayOpen('vt100.keyboard', 'vt100', 'text'), false);
  assert.equal(isTerminalTextOverlayOpen('ie15.keyboard', 'ie15', 'text'), false);
  assert.equal(isTerminalTextOverlayOpen('vt52.overview', 'vt52', 'text'), false);
  assert.equal(isTerminalTextOverlayOpen('vt100.overview', 'vt100', 'text'), false);
  assert.equal(isTerminalTextOverlayOpen('ie15.overview', 'ie15', 'text'), false);
  assert.equal(isTerminalTextOverlayOpen('vt52.screen', 'vt52', 'crt'), false);
  assert.equal(isTerminalTextOverlayOpen('room', null, 'text'), false);
  assert.equal(isTerminalTextOverlayOpen('vt52.screen', null, 'text'), false);
  assert.equal(isTerminalTextOverlayOpen('vt100.screen', 'vt52', 'text'), false);
  assert.equal(isTerminalTextOverlayOpen('ie15.screen', 'vt100', 'text'), false);
});
