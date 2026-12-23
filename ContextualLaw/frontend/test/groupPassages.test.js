import test from 'node:test';
import assert from 'node:assert/strict';
import { groupPassages } from '../src/groupPassages.js';

const article = { id: 'A/D12', loai_thanh_phan: 'Điều' };
const one = { id: 'A/D12/K1', loai_thanh_phan: 'Khoản', stt: 1 };
const two = { id: 'A/D12/K2', loai_thanh_phan: 'Khoản', stt: 2 };
const point = { id: 'A/D12/K2/dm1', loai_thanh_phan: 'Điểm', stt: 1 };
function hit(part, parents = [], children = [], id = 'A') {
    return { vanBan: { id }, thanhPhan: part, thanhPhanCha: parents, thanhPhanCon: children };
}

test('article plus two clauses renders once and retains the nested detail', () => {
    const groups = groupPassages([hit(one, [article]), hit(article, [], [one, two]), hit(two, [article], [point])]);
    assert.equal(groups.length, 1);
    const { tree, hit: merged } = groups[0];
    assert.equal(merged.thanhPhan.id, article.id);
    assert.deepEqual(tree.matches.map(x => x.part), [one, two]);
    assert.deepEqual(tree.other, []);
    assert.deepEqual(tree.matches[1].other, [point]);
});

test('nonadjacent siblings keep the first rank and do not cross document boundaries', () => {
    const other = hit(article, [], [], 'B');
    const groups = groupPassages([hit(two, [article]), other, hit(one, [article])]);
    assert.equal(groups.length, 2);
    assert.deepEqual(groups[0].tree.matches.map(x => x.part), [one, two]);
    assert.equal(groups[1].hit, other);
});

test('a matched point appears only once, other clauses stay collapsed', () => {
    const { tree } = groupPassages([hit(point, [article, two]), hit(two, [article], [point]),
        hit(article, [], [one, two])])[0];
    assert.deepEqual(tree.other, [one]);
    assert.deepEqual(tree.matches[0].matches.map(x => x.part), [point]);
    assert.deepEqual(tree.matches[0].other, []);
});

test('unrelated articles stay separate', () => {
    assert.equal(groupPassages([hit(article), hit({ ...article, id: 'A/D13' })]).length, 2);
});
