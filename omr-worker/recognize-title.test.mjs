import assert from 'node:assert/strict';
import test from 'node:test';
import { pickTitle } from './recognize-title.mjs';

function word(text, { line = 1, left = 600, width = 115, height = 48, confidence = 90 } = {}) {
    return [5, 1, 1, 1, line, 1, left, 40, width, height, confidence, text].join('\t');
}

test('prefers a prominent title over tempo, credit and lyrics', () => {
    const tsv = [
        word('Moderato', { line: 1, left: 125, height: 52 }),
        word('Thuyền', { line: 2, left: 610 }),
        word('Hoa', { line: 2, left: 750 }),
        word('Sáng tác: Phạm Thế Mỹ', { line: 3, left: 800, width: 390 }),
        word('Thuyền em đi trên sông', { line: 4, left: 350, width: 460, height: 24 }),
    ].join('\r\n');
    assert.equal(pickTitle(tsv, 1536), 'Thuyền Hoa');
});

test('keeps the title empty when the crop only has uncertain words or small text', () => {
    const tsv = [
        word('Nhan', { confidence: 23 }),
        word('Trang 2', { line: 2, height: 12 }),
        word('12345', { line: 3 }),
    ].join('\n');
    assert.equal(pickTitle(tsv, 1536), '');
    assert.equal(pickTitle('', 1536), '');
});

test('accepts a short Vietnamese title when it is confidently recognized', () => {
    assert.equal(pickTitle(word('Mẹ', { left: 710 }), 1536), 'Mẹ');
    assert.equal(pickTitle(word('Mẹ', { left: 710, confidence: 72 }), 1536), '');
});
