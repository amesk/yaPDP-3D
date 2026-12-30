import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDemoBuffer,
  createVT100DemoBuffer,
  VT_COLS,
  VT_ROWS,
} from '../src/vt100/terminalBuffer';

test('terminal demo buffers keep terminal geometry', () => {
  for (const buffer of [createDemoBuffer(), createVT100DemoBuffer()]) {
    assert.equal(buffer.lines.length, VT_ROWS);
    for (const line of buffer.lines) {
      assert.equal(line.length, VT_COLS);
    }
    assert.ok(buffer.cursorRow >= 0 && buffer.cursorRow < VT_ROWS);
    assert.ok(buffer.cursorCol >= 0 && buffer.cursorCol <= VT_COLS);
  }
});

test('VT52 and VT100 demo buffers identify their own models', () => {
  assert.ok(createDemoBuffer().lines[0].includes('DEC VT52'));
  assert.ok(createVT100DemoBuffer().lines[0].includes('DEC VT100'));
});

test('VT52 and VT100 demo headers keep the complete [80x24 MODE] badge', () => {
  // The badge sits at the right edge of the 80-column raster; a longer header
  // would be truncated by padLine and lose its closing bracket.
  assert.ok(createDemoBuffer().lines[0].includes('[80x24 MODE]'));
  assert.ok(createVT100DemoBuffer().lines[0].includes('[80x24 MODE]'));
});
