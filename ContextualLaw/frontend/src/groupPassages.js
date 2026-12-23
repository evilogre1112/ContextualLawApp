export function groupPassages(hits) {
    const groups = new Map();
    for (const hit of hits) {
        const path = [...(hit.thanhPhanCha ?? []), hit.thanhPhan];
        const start = path.findIndex(p => p.loai_thanh_phan === 'Điều' && p.id);
        const root = start < 0 ? hit.thanhPhan : path[start];
        const key = JSON.stringify([hit.vanBan?.id, root.id]);
        if (!groups.has(key)) {
            groups.set(key, { key, hit, root, parents: start < 0 ? [] : path.slice(0, start), paths: [] });
        }
        const group = groups.get(key);
        if (start >= 0) {
            if (group.parents.length < start) group.parents = path.slice(0, start);
            group.paths.push({ parts: path.slice(start), children: hit.thanhPhanCon ?? [] });
        }
    }
    return Array.from(groups.values(), group => {
        if (group.paths.length < 2) return { key: group.key, hit: group.hit };
        const tree = { part: group.root, children: new Map() };
        for (const { parts, children } of group.paths) {
            let node = tree;
            for (const part of parts.slice(1)) {
                node = child(node, part);
                node.matched = true;
            }
            node.part = parts.at(-1);
            for (const part of children) child(node, part);
        }
        return {
            key: group.key,
            hit: { vanBan: group.hit.vanBan, thanhPhan: tree.part, thanhPhanCha: group.parents },
            tree: ordered(tree),
        };
    });
}

function child(node, part) {
    if (!node.children.has(part.id)) {
        node.children.set(part.id, { part, matched: false, children: new Map() });
    }
    return node.children.get(part.id);
}

function ordered(node) {
    const children = Array.from(node.children.values()).sort((a, b) =>
        a.part.stt - b.part.stt || a.part.id.localeCompare(b.part.id, 'vi', { numeric: true }));
    return {
        part: node.part,
        matches: children.filter(c => c.matched).map(ordered),
        other: children.filter(c => !c.matched).map(c => c.part),
    };
}
