import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { annotate } from './entityLabels';
import { markedText } from './markedText';

const LEVEL_ORDER = { phan: 0, chuong: 1, muc: 2, dieu: 3, khoan: 4, diem: 5 };
const MAX_FILTER_RESULTS = 120;

const SECTION_PATTERNS = [
    { level: 'phan', regex: /^Phần\s+thứ\s+\S+/i },
    { level: 'chuong', regex: /^Chương\s+[IVXLCDM]+\b/i },
    { level: 'muc', regex: /^Mục\s+\d+\b/i },
    { level: 'dieu', regex: /^Điều\s+\d+[a-zđ]?\b\.?/i },
    { level: 'khoan', regex: /^(\d+[a-zđ]?)\.\s+/ },
    { level: 'diem', regex: /^([a-zđ])\)\s+/i },
];

function formatDate(value) {
    if (!value) return 'Chưa có dữ liệu';
    const parts = value.split('-');
    if (parts.length !== 3) return value;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function foldText(value) {
    return (value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd');
}

function makeShortLabel(level, line, subtitle) {
    if (subtitle) return `${line} — ${subtitle}`;
    if (level === 'khoan') {
        const m = line.match(/^(\d+[a-zđ]?)\.\s+(.*)$/);
        if (m) {
            const snippet = m[2].length > 52 ? m[2].slice(0, 52).trimEnd() + '…' : m[2];
            return `Khoản ${m[1]}: ${snippet}`;
        }
    }
    if (level === 'diem') {
        const m = line.match(/^([a-zđ])\)\s+(.*)$/i);
        if (m) {
            const snippet = m[2].length > 48 ? m[2].slice(0, 48).trimEnd() + '…' : m[2];
            return `Điểm ${m[1]}: ${snippet}`;
        }
    }
    return line;
}

function parseDocument(noiDung) {
    if (!noiDung) return { blocks: [], roots: [], totalNodes: 0 };
    const lines = noiDung.normalize('NFC').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const blocks = [];
    const roots = [];
    const stack = [];
    let count = 0;

    function currentRank() {
        return stack.length ? LEVEL_ORDER[stack[stack.length - 1].level] : -1;
    }

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        let matched = null;
        for (const p of SECTION_PATTERNS) {
            if (!p.regex.test(line)) continue;
            if (p.level === 'khoan' && !stack.some(n => n.level === 'dieu')) continue;
            if (p.level === 'diem' && !stack.some(n => n.level === 'khoan')) continue;
            matched = p;
            break;
        }

        if (matched) {
            count++;
            const anchor = `sec-${count}`;
            let subtitle = '';
            if ((matched.level === 'phan' || matched.level === 'chuong' || matched.level === 'muc') && i + 1 < lines.length) {
                const next = lines[i + 1];
                const nextIsHeading = SECTION_PATTERNS.slice(0, 4).some(p => p.regex.test(next));
                if (!nextIsHeading && next.length <= 180) {
                    subtitle = next;
                    i++;
                }
            }
            const label = makeShortLabel(matched.level, line, subtitle);
            const fullText = subtitle ? `${line} ${subtitle}` : line;
            const node = {
                id: anchor,
                level: matched.level,
                label,
                fullText,
                searchKey: foldText(`${fullText} ${label}`),
                children: [],
            };

            const rank = LEVEL_ORDER[matched.level];
            while (stack.length && currentRank() >= rank) {
                stack.pop();
            }
            if (stack.length) {
                stack[stack.length - 1].children.push(node);
            } else {
                roots.push(node);
            }
            stack.push(node);

            blocks.push({ type: matched.level, id: anchor, text: line, subtitle });
        } else {
            blocks.push({ type: 'p', id: `p-${i}`, text: line });
        }
    }
    return { blocks, roots, totalNodes: count };
}

function filterTree(nodes, needle, budget) {
    if (!needle) return nodes;
    const out = [];
    for (const node of nodes) {
        if (budget.remaining <= 0) {
            budget.truncated = true;
            break;
        }
        const selfMatch = node.searchKey.includes(needle);
        const matchedChildren = filterTree(node.children, needle, budget);
        if (selfMatch || matchedChildren.length > 0) {
            if (selfMatch) budget.remaining--;
            out.push({ ...node, children: matchedChildren });
        }
    }
    return out;
}

const TocBranch = memo(function TocBranch({ nodes, expanded, forceOpen, activeId, onToggle, onSelect }) {
    return <ul className="toc-tree">
        {nodes.map(node => {
            const hasChildren = node.children.length > 0;
            const defaultOpen = LEVEL_ORDER[node.level] <= LEVEL_ORDER.muc;
            const isOpen = forceOpen || (expanded[node.id] ?? defaultOpen);
            return <li key={node.id} className={`toc-node toc-node-${node.level}`}>
                <div className={`toc-row${activeId === node.id ? ' active' : ''}`}>
                    {hasChildren ? (
                        <button
                            type="button"
                            className="toc-toggle"
                            aria-expanded={isOpen}
                            aria-label={isOpen ? 'Thu gọn' : 'Mở rộng'}
                            onClick={() => onToggle(node.id, isOpen)}
                        >
                            {isOpen ? '▾' : '▸'}
                        </button>
                    ) : (
                        <span className="toc-leaf-dot" aria-hidden="true">•</span>
                    )}
                    <button
                        type="button"
                        className={`toc-item toc-${node.level}`}
                        onClick={() => onSelect(node.id)}
                        title={node.fullText}
                    >
                        {node.label}
                    </button>
                </div>
                {hasChildren && isOpen && (
                    <TocBranch
                        nodes={node.children}
                        expanded={expanded}
                        forceOpen={forceOpen}
                        activeId={activeId}
                        onToggle={onToggle}
                        onSelect={onSelect}
                    />
                )}
            </li>;
        })}
    </ul>;
});

const DocumentBody = memo(function DocumentBody({ blocks, activeId }) {
    return <div className="doc-body">
        {blocks.length ? blocks.map(item => {
            const block = { ...item, text: markedText(item.text, item.marks),
                subtitle: markedText(item.subtitle, item.subMarks) };
            const isActive = activeId === block.id;
            if (block.type === 'phan') {
                return <div key={block.id} id={block.id} className={`doc-sec doc-sec-phan${isActive ? ' doc-highlight' : ''}`}>
                    <h2>{block.text}</h2>
                    {block.subtitle && <p className="doc-sec-sub">{block.subtitle}</p>}
                </div>;
            }
            if (block.type === 'chuong') {
                return <div key={block.id} id={block.id} className={`doc-sec doc-sec-chuong${isActive ? ' doc-highlight' : ''}`}>
                    <h3>{block.text}</h3>
                    {block.subtitle && <p className="doc-sec-sub">{block.subtitle}</p>}
                </div>;
            }
            if (block.type === 'muc') {
                return <div key={block.id} id={block.id} className={`doc-sec doc-sec-muc${isActive ? ' doc-highlight' : ''}`}>
                    <h4>{block.text}</h4>
                    {block.subtitle && <p className="doc-sec-sub">{block.subtitle}</p>}
                </div>;
            }
            if (block.type === 'dieu') {
                return <h5 key={block.id} id={block.id} className={`doc-sec doc-sec-dieu${isActive ? ' doc-highlight' : ''}`}>
                    {block.text}
                </h5>;
            }
            if (block.type === 'khoan') {
                return <p key={block.id} id={block.id} className={`doc-sec doc-para doc-para-khoan${isActive ? ' doc-highlight' : ''}`}>
                    {block.text}
                </p>;
            }
            if (block.type === 'diem') {
                return <p key={block.id} id={block.id} className={`doc-sec doc-para doc-para-diem${isActive ? ' doc-highlight' : ''}`}>
                    {block.text}
                </p>;
            }
            return <p key={block.id} className="doc-para">{block.text}</p>;
        }) : <p className="doc-para">Văn bản chưa có nội dung toàn văn.</p>}
    </div>;
});

function DocumentToc({ roots, activeId, onSelect }) {
    const [tocQuery, setTocQuery] = useState('');
    const deferredQuery = useDeferredValue(tocQuery);
    const [expanded, setExpanded] = useState({});

    const needle = useMemo(() => foldText(deferredQuery.trim()), [deferredQuery]);
    const { filteredRoots, truncated } = useMemo(() => {
        if (!needle) return { filteredRoots: roots, truncated: false };
        const budget = { remaining: MAX_FILTER_RESULTS, truncated: false };
        return { filteredRoots: filterTree(roots, needle, budget), truncated: budget.truncated };
    }, [roots, needle]);

    const toggleNode = useCallback((id, currentOpen) => {
        setExpanded(prev => ({ ...prev, [id]: !currentOpen }));
    }, []);

    return <aside className="doc-toc" aria-label="Mục lục văn bản">
        <div className="doc-toc-head">
            <h2>Mục lục</h2>
            <input
                type="search"
                value={tocQuery}
                onChange={e => setTocQuery(e.target.value)}
                placeholder="Lọc nhanh Chương, Điều, Khoản…"
                aria-label="Lọc mục lục"
            />
        </div>
        <div className="doc-toc-list" role="navigation" aria-label="Danh sách mục lục">
            {filteredRoots.length ? (
                <>
                    <TocBranch
                        nodes={filteredRoots}
                        expanded={expanded}
                        forceOpen={Boolean(needle)}
                        activeId={activeId}
                        onToggle={toggleNode}
                        onSelect={onSelect}
                    />
                    {truncated && (
                        <p className="toc-empty">Hiển thị {MAX_FILTER_RESULTS} mục khớp đầu tiên — nhập thêm từ khóa để thu hẹp.</p>
                    )}
                </>
            ) : <p className="toc-empty">Không tìm thấy mục phù hợp.</p>}
        </div>
    </aside>;
}

export function DocumentDetail({ doc, loading, error, onRetry, getData }) {
    const [tab, setTab] = useState('content');
    const [activeId, setActiveId] = useState('');

    const { blocks, roots } = useMemo(() => parseDocument(doc?.noiDung), [doc?.noiDung]);
    const [components, setComponents] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const id = doc?.id;
    useEffect(() => {
        if (!id) return;
        const controller = new AbortController();
        getData('Article/' + encodeURIComponent(id) + '/entities', controller.signal)
            .then(data => {
                if (!controller.signal.aborted) setComponents(Array.isArray(data) ? data : false);
            })
            .catch(() => { if (!controller.signal.aborted) setComponents(false); });
        return () => controller.abort();
    }, [getData, id, attempt]);
    const marked = useMemo(() => components ? annotate(blocks, components) : blocks, [blocks, components]);

    const scrollToSection = useCallback(id => {
        setActiveId(id);
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, []);

    if (loading) return <p role="status">Đang tải chi tiết văn bản…</p>;
    if (error) {
        return <p role="alert">Chưa tải được dữ liệu văn bản. <button onClick={onRetry}>Thử lại</button></p>;
    }
    if (!doc) {
        return <div className="doc-empty">
            <p>Không tìm thấy văn bản yêu cầu.</p>
            <a className="doc-back" href="#van-ban">← Quay lại danh sách văn bản</a>
        </div>;
    }

    const title = (doc.tenVanBan?.replace(/^LUẬT\s+/, 'Luật ') || doc.soHieu || 'Văn bản pháp luật').normalize('NFC');
    const status = doc.tinhTrangHieuLuc?.trim();

    const attributes = [
        { label: 'Số hiệu', value: doc.soHieu || 'Chưa có dữ liệu' },
        { label: 'Loại văn bản', value: doc.loaiVanBan || 'Chưa có dữ liệu' },
        { label: 'Ngành', value: doc.nganh || 'Chưa có dữ liệu' },
        { label: 'Lĩnh vực', value: doc.linhVuc || 'Chưa phân loại' },
        { label: 'Tình trạng hiệu lực', value: status || 'Chưa có dữ liệu', isStatus: Boolean(status) },
        { label: 'Cơ quan ban hành', value: doc.coQuanBanHanh || 'Chưa có dữ liệu' },
        { label: 'Chức danh', value: doc.chucDanh || 'Chưa có dữ liệu' },
        { label: 'Người ký', value: doc.nguoiKy || 'Chưa có dữ liệu' },
        { label: 'Ngày ban hành', value: formatDate(doc.ngayBanHanh) },
        { label: 'Ngày có hiệu lực', value: formatDate(doc.ngayCoHieuLuc) },
        { label: 'Ngày hết hiệu lực', value: formatDate(doc.ngayHetHieuLuc) },
    ];

    return <div className="doc-detail">
        <div className="doc-top">
            <a className="doc-back" href="#van-ban">← Danh sách văn bản</a>
            {/^https?:\/\//i.test(doc.url) && (
                <a className="doc-external" href={doc.url} target="_blank" rel="noreferrer">
                    Văn bản gốc ↗
                </a>
            )}
        </div>

        <header className="doc-header">
            <div className="doc-badges">
                {doc.loaiVanBan && <span className="doc-type-badge">{doc.loaiVanBan}</span>}
                {status && <span className="validity-status" data-status={status}>{status}</span>}
                {doc.soHieu && <span className="doc-code">{doc.soHieu}</span>}
                {doc.coQuanBanHanh && <span className="doc-org">· {doc.coQuanBanHanh}</span>}
            </div>
            <h1 className="doc-title">{title}</h1>
            <div className="doc-summary-dates">
                <span>Ban hành: <strong>{formatDate(doc.ngayBanHanh)}</strong></span>
                <span>Hiệu lực: <strong>{formatDate(doc.ngayCoHieuLuc)}</strong></span>
                {doc.ngayHetHieuLuc && <span>Hết hiệu lực: <strong>{formatDate(doc.ngayHetHieuLuc)}</strong></span>}
            </div>
        </header>

        <div className="doc-tabs" role="tablist" aria-label="Thông tin văn bản">
            <button type="button" role="tab" aria-selected={tab === 'content'}
                className={tab === 'content' ? 'active' : ''} onClick={() => setTab('content')}>
                Nội dung văn bản
            </button>
            <button type="button" role="tab" aria-selected={tab === 'attributes'}
                className={tab === 'attributes' ? 'active' : ''} onClick={() => setTab('attributes')}>
                Thuộc tính
            </button>
        </div>

        {tab === 'content' ? (
            <div className="doc-reader">
                {roots.length > 0 && (
                    <DocumentToc roots={roots} activeId={activeId} onSelect={scrollToSection} />
                )}
                <div className="reading-column">
                    {components === false && <button className="entity-retry" onClick={() => {
                        setComponents(null);
                        setAttempt(n => n + 1);
                    }}>Thử tải lại nhãn</button>}
                    <DocumentBody blocks={marked} activeId={activeId} />
                </div>
            </div>
        ) : (
            <section className="doc-attrs" aria-label="Thuộc tính văn bản">
                <dl className="doc-attrs-grid">
                    {attributes.map(attr => (
                        <div key={attr.label} className="doc-attr-row">
                            <dt>{attr.label}</dt>
                            <dd>
                                {attr.isStatus
                                    ? <span className="validity-status" data-status={attr.value}>{attr.value}</span>
                                    : attr.value}
                            </dd>
                        </div>
                    ))}
                    {/^https?:\/\//i.test(doc.url) && (
                        <div className="doc-attr-row doc-attr-wide">
                            <dt>Nguồn công bố</dt>
                            <dd>
                                <a href={doc.url} target="_blank" rel="noreferrer">{doc.url}</a>
                            </dd>
                        </div>
                    )}
                </dl>
            </section>
        )}
    </div>;
}
