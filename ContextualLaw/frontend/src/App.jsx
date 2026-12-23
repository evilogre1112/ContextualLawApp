import { createContext, useContext, useEffect, useState } from 'react';
import { markedText } from './markedText';
import { spans } from './entityLabels';
import { DocumentDetail } from './DocumentDetail';
import { Feedback } from './Feedback';
import { useFeedback } from './useFeedback';
import { groupPassages } from './groupPassages';
import './App.css';

const paths = {
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
    external: 'M14 4h6v6M20 4L10 14M10 5H4v15h15v-6',
    file: 'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h6',
    scales: 'M12 3v17M6 21h12M3 7l9-2 9 2M5 7l-4 8h8L5 7M19 7l-4 8h8l-4-8M1 15q4 5 8 0M15 15q4 5 8 0',
    arrow: 'M4 12h16m-6-6 6 6-6 6',
};

function Icon({ name, size = 20 }) {
    return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
        fill="none" stroke="currentColor" strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

async function getData(path, signal) {
    const response = await fetch('http://localhost:8080/api/' + path, { signal });
    if (response.status === 503 && path.startsWith('Find?')) {
        throw new Error('index-loading');
    }
    if (!response.ok) throw new Error();
    return response.json();
}

async function loadLibrary(signal) {
    const documents = [];
    let page = 0;
    let result;
    do {
        result = await getData('Article?trang=' + page + '&soLuong=20', signal);
        for (const item of result.content) {
            const { id, tenVanBan, soHieu, coQuanBanHanh, loaiVanBan, url, ngayBanHanh,
                ngayCoHieuLuc, ngayHetHieuLuc, tinhTrangHieuLuc, noiDung, nganh, linhVuc,
                chucDanh, nguoiKy } = item;
            documents.push({ id, tenVanBan, soHieu, coQuanBanHanh, loaiVanBan, url, ngayBanHanh,
                ngayCoHieuLuc, ngayHetHieuLuc, tinhTrangHieuLuc, noiDung, nganh, linhVuc,
                chucDanh, nguoiKy });
        }
        page++;
    } while (page < result.totalPages);
    return documents.sort((a, b) => (b.ngayBanHanh || '').localeCompare(a.ngayBanHanh || ''));
}

const recentSearches = new Map();
const cacheDuration = 60_000;
const cacheLimit = 20;

async function loadSearch(query, signal) {
    const cached = recentSearches.get(query);
    if (cached && Date.now() < cached.expires) return cached.data;

    const data = await getData('Find?q=' + encodeURIComponent(query) + '&k=10', signal);
    if (!signal.aborted && Array.isArray(data) && data.length > 0) {
        recentSearches.delete(query);
        if (recentSearches.size >= cacheLimit) {
            recentSearches.delete(recentSearches.keys().next().value);
        }
        recentSearches.set(query, { data, expires: Date.now() + cacheDuration });
    }
    return data;
}

function useData(query) {
    const [version, setVersion] = useState(0);
    const [result, setResult] = useState(null);
    useEffect(() => {
        const controller = new AbortController();
        const signal = controller.signal;
        let timer;
        let attempts = 0;
        async function load() {
            if (signal.aborted) return;
            try {
                const data = await (query ? loadSearch(query, signal) : loadLibrary(signal));
                if (!signal.aborted) setResult({ data });
            } catch (err) {
                if (signal.aborted) return;
                if (query && err.message === 'index-loading') {
                    setResult({ indexing: true });
                    timer = setTimeout(load, 2500);
                } else if (!query && err instanceof TypeError) {
                    setResult({ reconnecting: true });
                    timer = setTimeout(load, Math.min(15000, 2000 * ++attempts));
                } else {
                    setResult({ error: true });
                }
            }
        }
        queueMicrotask(load);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [query, version]);
    function retry() {
        setResult(null);
        setVersion(version + 1);
    }
    return { result, retry };
}

function Source({ doc, detailHref }) {
    const title = doc.tenVanBan?.replace(/^LUẬT\s+/, 'Luật ') || doc.soHieu || 'Văn bản pháp luật';
    const label = <>
        <span className="meta">
            {doc.loaiVanBan && <span className="doc-type-chip">{doc.loaiVanBan}</span>}
            {[doc.soHieu, doc.coQuanBanHanh].filter(Boolean).join('  ·  ')}
        </span>
        <strong>{title}</strong>
    </>;
    if (detailHref) {
        return <a className="source" href={detailHref}>{label}</a>;
    }
    return /^https?:\/\//i.test(doc.url)
        ? <a className="source" href={doc.url} target="_blank" rel="noreferrer">{label}<Icon name="external" size={17} /></a>
        : <div className="source">{label}</div>;
}

function DocumentDate({ value }) {
    if (!value) return <span className="date-missing">Chưa có dữ liệu</span>;
    const [year, month, day] = value.split('-');
    return <time dateTime={value}>{day}/{month}/{year}</time>;
}

function Validity({ doc }) {
    const status = doc.tinhTrangHieuLuc?.trim();
    return <div className="validity" role="group" aria-label="Hiệu lực của văn bản">
        <span>Ngày có hiệu lực <DocumentDate value={doc.ngayCoHieuLuc} /></span>
        <span>Ngày hết hiệu lực <DocumentDate value={doc.ngayHetHieuLuc} /></span>
        {status && <span className="validity-status" data-status={status}
            title="Tình trạng của toàn văn bản theo cơ sở dữ liệu">{status}</span>}
    </div>;
}

function DocumentRow({ doc }) {
    const detailHref = doc.id ? '#van-ban/' + encodeURIComponent(doc.id) : '';
    return <article>
        <span className="paper"><Icon name="file" size={23} /></span>
        <div className="content">
            <Source doc={doc} detailHref={detailHref} />
            <Validity doc={doc} />
            <div className="doc-row-actions">
                {detailHref && <a className="detail-btn" href={detailHref}>Xem chi tiết</a>}
                {/^https?:\/\//i.test(doc.url) && (
                    <a className="source-ext" href={doc.url} target="_blank" rel="noreferrer">
                        Văn bản gốc <Icon name="external" size={14} />
                    </a>
                )}
            </div>
        </div>
    </article>;
}

function citationLabel(part) {
    const text = part.noi_dung?.trim() || '';
    switch (part.loai_thanh_phan) {
        case 'Điều': return text.match(/^Điều\s+\d+[a-zđ]*/i)?.[0];
        case 'Khoản':
        case 'Điểm': {
            const type = part.loai_thanh_phan;
            const number = type === 'Khoản'
                ? text.match(/^(?:Khoản\s+)?(\d+[a-zđ]*)[.)\s]/i)
                : text.match(/^(?:Điểm\s+)?([a-zđ])[.)\s]/i);
            return number && type + ' ' + number[1];
        }
    }
}

const ResultMarks = createContext(null);

function PartText({ part }) {
    const marks = useContext(ResultMarks)?.get(part.id);
    return markedText(part.noi_dung?.trim().normalize('NFC'), marks);
}

function ResultEntities({ hits, children }) {
    const [marks, setMarks] = useState(new Map());
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        const docs = new Map();
        for (const hit of hits) {
            const id = hit.vanBan?.id;
            if (!id) continue;
            if (!docs.has(id)) docs.set(id, new Map());
            const parts = [...hit.thanhPhanCha || [], hit.thanhPhan, ...hit.thanhPhanCon || []];
            for (const part of parts) {
                if (part.noi_dung) docs.get(id).set(part.id, part.noi_dung.trim().normalize('NFC'));
            }
        }
        for (const [id, parts] of docs) {
            getData('Article/' + encodeURIComponent(id) + '/entities', signal).then(rows => {
                if (signal.aborted) return;
                const found = [];
                for (const row of rows) {
                    const text = parts.get(row.id);
                    if (!text) continue;
                    const matches = spans(text, row.entities);
                    if (matches.length) found.push([row.id, matches]);
                }
                if (found.length) setMarks(previous => new Map([...previous, ...found]));
            }).catch(() => { if (!signal.aborted) setFailed(true); });
        }
        return () => controller.abort();
    }, [hits, attempt]);
    return <>
        {failed && <button className="entity-retry" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>
            Thử tải lại nhãn
        </button>}
        <ResultMarks.Provider value={marks}>{children}</ResultMarks.Provider>
    </>;
}

function MatchedParts({ node }) {
    return <>
        {node.matches.map(child => <div className="matched-part" key={child.part.id}>
            <p><PartText part={child.part} /></p>
            <MatchedParts node={child} />
        </div>)}
        {node.other.length > 0 && <details>
            <summary>Xem chi tiết ({node.other.length})</summary>
            {node.other.map(part => <p key={part.id}><PartText part={part} /></p>)}
        </details>}
    </>;
}

function Passage({ hit, tree, doc, feedback, position }) {
    const parents = hit.thanhPhanCha || [];
    const directParent = parents[parents.length - 1]?.noi_dung?.trim();
    const article = parents.find(part => part.loai_thanh_phan === 'Điều');
    const vehicle = article?.noi_dung?.match(/người điều khiển (xe mô tô|xe ô tô|xe đạp|xe máy chuyên dùng)(?!\p{L})/iu)?.[1];
    const children = hit.thanhPhanCon || [];
    const reference = [...parents, hit.thanhPhan].map(citationLabel).filter(Boolean).join(' · ');
    const name = doc.soHieu ? [doc.loaiVanBan, doc.soHieu].filter(Boolean).join(' ') : 'Văn bản gốc';
    return <article className="passage">
        {vehicle && directParent !== article.noi_dung.trim() &&
            <strong>{vehicle === 'xe mô tô' ? 'Xe mô tô, xe gắn máy' : 'X' + vehicle.slice(1)}</strong>}
        {tree ? <>
            <p className="direct-parent"><PartText part={tree.part} /></p>
            <MatchedParts node={tree} />
        </> : <>
            {directParent && <p className="direct-parent"><PartText part={parents.at(-1)} /></p>}
            <p><PartText part={hit.thanhPhan} /></p>
        </>}
        <div className="citation">
            {reference && <span>{reference}</span>}
            {doc.id
                ? <a href={'#van-ban/' + encodeURIComponent(doc.id)} title={doc.tenVanBan}>{name}</a>
                : <span>{name}</span>}
            {/^https?:\/\//i.test(doc.url) && (
                <a className="source-ext" href={doc.url} target="_blank" rel="noreferrer" title="Mở văn bản gốc trên vbpl.vn">
                    Văn bản gốc <Icon name="external" size={14} />
                </a>
            )}
        </div>
        <Validity doc={doc} />
        {children.length > 0 && <details>
            <summary>Xem chi tiết ({children.length})</summary>
            {children.map(part => <p key={part.id}><PartText part={part} /></p>)}
        </details>}
        <details className="context">
            <summary>Trích dẫn đầy đủ</summary>
            <Source doc={doc} />
            {parents.map(part => <p key={part.id}><PartText part={part} /></p>)}
        </details>
        <Feedback feedback={feedback} type="PASSAGE" targetId={hit.thanhPhan.id} position={position} />
    </article>;
}

function fold(value) {
    return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd');
}

function Notice({ request }) {
    if (request.result?.indexing) return <p role="status">Đang tìm kiếm…</p>;
    if (request.result?.reconnecting) return <p role="status">Chưa kết nối được với máy chủ. Đang tự thử lại… <button onClick={request.retry}>Thử ngay</button></p>;
    if (!request.result) return <p role="status">Đang tìm kiếm…</p>;
    return <p role="alert">Chưa tải được dữ liệu. <button onClick={request.retry}>Thử lại</button></p>;
}

function TypeFilter({ documents, value, onChange }) {
    const types = [...new Set(documents.map(doc => doc.loaiVanBan).filter(Boolean))];
    return <select aria-label="Loại văn bản" value={value} onChange={event => onChange(event.target.value)}>
        <option value="">Tất cả loại văn bản</option>
        {types.map(name => <option key={name}>{name}</option>)}
    </select>;
}

function Results({ query, documents }) {
    const [type, setType] = useState('');
    const request = useData(query);
    const feedback = useFeedback(query);
    const allMatches = documents.filter(doc => fold(doc.soHieu + ' ' + doc.tenVanBan).includes(fold(query)));
    const matches = allMatches.filter(doc => !type || doc.loaiVanBan === type);
    const hits = request.result?.data;
    const filteredHits = Array.isArray(hits)
        ? groupPassages(hits)
            .map(group => {
                const doc = documents.find(item => item.id === group.hit.vanBan?.id);
                return { ...group, doc };
            })
            .filter(({ doc }) => !type || doc?.loaiVanBan === type)
        : null;
    const hasAnyRaw = allMatches.length > 0 || (Array.isArray(hits) && hits.length > 0);
    return <>
        <div className="heading">
            <h2 className="results-title">Kết quả cho “{query}”</h2>
            <TypeFilter documents={documents} value={type} onChange={setType} />
        </div>
        {matches.map(doc => <DocumentRow key={doc.id} doc={doc} />)}
        {!Array.isArray(filteredHits) ? <Notice request={request} /> :
            <ResultEntities hits={hits}>{filteredHits.map(({ key, hit, tree, doc }, index) => {
                const source = hit.vanBan ?? {};
                return <Passage key={key} hit={hit} tree={tree}
                    feedback={feedback} position={index + 1}
                    doc={{ ...doc, tenVanBan: source.ten || doc?.tenVanBan, url: source.url || doc?.url }} />;
            })}</ResultEntities>}
        {!matches.length && filteredHits?.length === 0 && (
            <p>{type && hasAnyRaw
                ? 'Không có kết quả thuộc loại văn bản đã chọn.'
                : 'Chưa tìm thấy điều luật phù hợp trong các văn bản hiện có.'}</p>
        )}
    </>;
}

function Search({ query }) {
    return <section className="hero">
        <div className="wrap">
            <h1>Tra cứu pháp luật</h1>
            <form role="search" onSubmit={event => {
                event.preventDefault();
                const term = event.currentTarget.elements.term.value.trim();
                if (term) location.hash = 'tim-kiem/' + encodeURIComponent(term);
            }}>
                <Icon name="search" size={23} />
                <input name="term" type="search" defaultValue={query} required pattern=".*\S.*"
                    aria-label="Từ khóa hoặc số hiệu văn bản" placeholder="Nhập từ khóa, câu hỏi hoặc số hiệu văn bản" />
                <button>Tìm kiếm</button>
            </form>
            <div className="suggestions">Gợi ý
                {['Vượt đèn đỏ', 'Giấy phép lái xe', 'Kết hôn'].map(term =>
                    <a key={term} href={'#tim-kiem/' + encodeURIComponent(term)}>{term}</a>)}
            </div>
        </div>
    </section>;
}

function Pagination({ page, totalPages, onChange }) {
    if (totalPages <= 1) return null;
    const pages = Array.from({ length: totalPages }, (_, i) => i + 1);
    return <nav className="pagination" aria-label="Phân trang văn bản">
        <button type="button" className="page-btn" disabled={page <= 1}
            onClick={() => onChange(page - 1)}>
            ‹ Trước
        </button>
        {pages.map(num => (
            <button key={num} type="button"
                className={`page-btn${num === page ? ' active' : ''}`}
                aria-current={num === page ? 'page' : undefined}
                onClick={() => onChange(num)}>
                {num}
            </button>
        ))}
        <button type="button" className="page-btn" disabled={page >= totalPages}
            onClick={() => onChange(page + 1)}>
            Sau ›
        </button>
    </nav>;
}

function Library({ request, home }) {
    const [type, setType] = useState('');
    const [page, setPage] = useState(1);
    const pageSize = 5;
    const documents = request.result?.data || [];
    const byType = documents.filter(doc => !type || doc.loaiVanBan === type);
    const totalPages = Math.max(1, Math.ceil(byType.length / pageSize));
    const currentPage = Math.min(page, totalPages);
    const filtered = byType.slice((currentPage - 1) * pageSize, currentPage * pageSize);

    function handleTypeChange(nextType) {
        setType(nextType);
        setPage(1);
    }

    function handlePageChange(nextPage) {
        setPage(nextPage);
        document.querySelector('.list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    return <>
        <div className="heading">
            <h2>Văn bản pháp luật</h2>
            <div className="heading-actions">
                <TypeFilter documents={documents} value={type} onChange={handleTypeChange} />
                {home && <a href="#van-ban">Xem tất cả <Icon name="arrow" size={17} /></a>}
            </div>
        </div>
        {!request.result?.data ? <Notice request={request} /> :
            filtered.length ? <>
                {filtered.map(doc => <DocumentRow key={doc.id} doc={doc} />)}
                <Pagination page={currentPage} totalPages={totalPages} onChange={handlePageChange} />
            </> : <p>Chưa có văn bản.</p>}
    </>;
}

export default function App() {
    const [hash, setHash] = useState(location.hash);
    const library = useData('');
    useEffect(() => {
        function navigate() {
            setHash(location.hash);
            window.scrollTo(0, 0);
        }
        window.addEventListener('hashchange', navigate);
        return () => window.removeEventListener('hashchange', navigate);
    }, []);
    const isDocDetail = hash.startsWith('#van-ban/');
    const detailId = isDocDetail ? (() => {
        try { return decodeURIComponent(hash.slice(9)); } catch { return ''; }
    })() : '';
    const page = (hash === '#van-ban' || isDocDetail) ? '#van-ban' : '#tra-cuu';
    let query = '';
    if (hash.startsWith('#tim-kiem/')) {
        try { query = decodeURIComponent(hash.slice(10)); } catch { query = ''; }
    }
    const documents = library.result?.data || [];
    const activeDoc = detailId ? documents.find(item => item.id === detailId) : null;
    return <>
        <header><div className="wrap">
            <a className="brand" href="#tra-cuu"><Icon name="scales" size={33} />ContextualLaw</a>
            <nav>
                {Object.entries({'#tra-cuu': 'Tra cứu', '#van-ban': 'Văn bản'}).map(([url, name]) =>
                    <a key={url} href={url} aria-current={page === url ? 'page' : undefined}>
                        {name}
                    </a>)}
            </nav>
        </div></header>
        <main>
            {page === '#tra-cuu' && <Search key={query} query={query} />}
            <section className="wrap list">
                {isDocDetail && library.result?.reconnecting ? <Notice request={library} /> : isDocDetail ? (
                    <DocumentDetail
                        getData={getData}
                        key={detailId}
                        doc={activeDoc}
                        loading={!library.result}
                        error={Boolean(library.result?.error)}
                        onRetry={library.retry}
                    />
                ) : query ? (
                    <Results key={query} query={query} documents={documents} />
                ) : (
                    <Library key={page} home={page === '#tra-cuu'} request={library} />
                )}
            </section>
        </main>
    </>;
}
