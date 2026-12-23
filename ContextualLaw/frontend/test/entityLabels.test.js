import test from 'node:test';
import assert from 'node:assert/strict';
import { annotate, spans } from '../src/entityLabels.js';

test('names stay within the component, including continuation paragraphs', () => {
    const blocks = ['Điều 14.', 'Ủy ban nhân dân', 'Điều 15.', 'Ủy ban nhân dân'].map(text => ({ text }));
    const entities = [{ name: 'uỷ ban', type: 'CQ' }];
    const result = annotate(blocks, [{ content: ['Điều 14.\nỦy ban nhân dân\n'], entities }]);
    assert.equal(result[1].marks[0].end, 6);
    assert.equal(result[3].marks, undefined);
    assert.ok(annotate(blocks, [{ content: 'Ủy ban nhân dân', entities }]).every(b => !b.marks));
});

test('prefer longer matches, preserve repeated names and word boundaries', () => {
    const text = 'Bộ Công an, bộ   công an và bộn.';
    const hits = spans(text, ['bộ', 'bộ công an'].map(name => ({ name, type: 'CQ' })));
    assert.deepEqual(hits.map(h => text.slice(h.start, h.end)), ['Bộ Công an', 'bộ   công an']);
});

test('quantity suffix covers the entire grouped number, not the clause number', () => {
    const text = '6. Phạt tiền từ 2.000.000 đồng đến 10.000.000 đồng';
    const hits = spans(text, [{ name: '000.000 đồng', type: 'SL' }]);
    assert.deepEqual(hits.map(h => text.slice(h.start, h.end)), ['2.000.000 đồng', '10.000.000 đồng']);
});

test('numeric punctuation is literal', () => {
    assert.equal(spans('1.000 đồng 1x000 đồng', [{ name: '1.000 đồng', type: 'SL' }]).length, 1);
});
