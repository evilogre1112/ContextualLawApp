export const labels = {
    CQ: 'Cơ quan',
    NG: 'Thời gian',
    SL: 'Số lượng',
    VBPL: 'Văn bản pháp luật',
    ĐT: 'Đối tượng',
};

function key(text) {
    return text.normalize('NFC').toLowerCase().replace(/uỷ/g, 'ủy')
        .replace(/oà/g, 'òa').replace(/oá/g, 'óa').replace(/oạ/g, 'ọa');
}

function lineKey(text) {
    return key(text.trim()).replace(/\s+/gu, ' ');
}

export function spans(text, entities) {
    const source = key(text);
    const matches = new Map();
    for (const { name, type } of entities) {
        if (!name?.trim() || !type) continue;
        const pattern = lineKey(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(' ', '\\s+');
        const word = '[\\p{L}\\p{M}\\p{N}_]';
        const re = new RegExp(`(?<!${word})${pattern}(?!${word})`, 'gu');
        for (const hit of source.matchAll(re)) {
            let start = hit.index;
            const end = hit.index + hit[0].length;
            if (type === 'SL' && /^\d{3}(?:\.\d{3})*(?:\s|$)/u.test(hit[0])) {
                const prefix = source.slice(0, start).match(/(?<![\p{L}\p{N}_])\d{1,3}(?:\.\d{3})*\.$/u);
                if (prefix) start -= prefix[0].length;
            }
            const id = start + '-' + end;
            if (!matches.has(id)) matches.set(id, { start, end, types: new Set() });
            matches.get(id).types.add(type);
        }
    }
    const result = [];
    for (const hit of [...matches.values()].sort((a,b) => a.start - b.start || b.end - a.end)) {
        if (hit.start >= (result.at(-1)?.end ?? 0)) result.push(hit);
    }
    return result;
}

export function annotate(blocks, components) {
    const lines = blocks.flatMap(block => block.subtitle
        ? [block.text, block.subtitle] : [block.text]);
    const keys = lines.map(lineKey);
    const positions = new Map();
    keys.forEach((line, i) => {
        if (!positions.has(line)) positions.set(line, []);
        positions.get(line).push(i);
    });
    const marks = new Map();
    for (const { content, entities } of components) {
        const parts = (Array.isArray(content) ? content.join('\n') : content || '')
            .split(/\r?\n/).map(lineKey).filter(Boolean);
        const starts = positions.get(parts[0])?.filter(i => parts.every((part,j) => keys[i+j] === part));
        if (starts?.length !== 1) continue;
        parts.forEach((_, j) => {
            const i = starts[0] + j;
            const hits = spans(lines[i], entities);
            if (hits.length) marks.set(i, hits);
        });
    }
    let i = 0;
    return blocks.map(block => ({
        ...block, marks: marks.get(i++), subMarks: block.subtitle ? marks.get(i++) : undefined,
    }));
}
