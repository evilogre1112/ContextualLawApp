import { useState } from 'react';
import './App.css';

// Địa chỉ backend Spring Boot (đổi cổng nếu bạn chạy cổng khác)
const API = 'http://localhost:8080';

/* ---------- Hàm gọi API dùng chung ---------- */
async function callApi(path, { method = 'GET', body, asText = false } = {}) {
    const options = { method };
    if (body !== undefined) {
        options.headers = {
            'Content-Type': asText ? 'text/plain; charset=UTF-8' : 'application/json',
        };
        options.body = asText ? body : JSON.stringify(body);
    }
    const res = await fetch(API + path, options);
    const raw = await res.text();
    let data;
    try {
        data = raw ? JSON.parse(raw) : null;
    } catch {
        data = raw;
    }
    if (!res.ok) {
        const msg = (data && (data.error || data.message)) || `Lỗi ${res.status}`;
        throw new Error(msg);
    }
    return data;
}

/* ---------- Hook: chạy 1 lời gọi API, giữ trạng thái ---------- */
function useApi() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const run = async (fn) => {
        setLoading(true);
        setError('');
        try {
            setData(await fn());
        } catch (e) {
            setData(null);
            setError(e.message);
        } finally {
            setLoading(false);
        }
    };
    return { data, loading, error, run, setError };
}

/* ---------- Hiển thị kết quả: bảng nếu là mảng, JSON nếu không ---------- */
function cell(v) {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return s.length > 80 ? s.slice(0, 80) + '…' : s;
}

function Result({ data, loading, error }) {
    if (loading) return <p className="muted">Đang xử lý...</p>;
    if (error) return <p className="error">{error}</p>;
    if (data === null || data === undefined) return null;

    const isTable =
        Array.isArray(data) && data.length > 0 && typeof data[0] === 'object';

    if (isTable) {
        const columns = Object.keys(data[0]);
        return (
            <div className="result">
                <p className="muted">{data.length} kết quả</p>
                <div className="table-wrap">
                    <table>
                        <thead>
                        <tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr>
                        </thead>
                        <tbody>
                        {data.map((row, i) => (
                            <tr key={i}>
                                {columns.map((c) => <td key={c}>{cell(row[c])}</td>)}
                            </tr>
                        ))}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    }
    if (Array.isArray(data) && data.length === 0) {
        return <p className="muted">Không có kết quả.</p>;
    }
    return <pre className="json">{JSON.stringify(data, null, 2)}</pre>;
}

/* ================= TAB 1: Văn bản (ArticleApi) ================= */
const EMPTY_FORM = {
    id: '',
    tenVanBan: '',
    url: '',
    noiDung: '',
    soHieu: '',
    nganh: '',
    linhVuc: '',
    chucDanh: '',
    loaiVanBan: '',
    tinhTrangHieuLuc: '',
    ngayBanHanh: '',
    ngayCoHieuLuc: '',
    ngayHetHieuLuc: '',
    coQuanBanHanh: '',
    nguoiKy: '',
    vanBan_VanBans: '[]',
    vanBan_ThanPhans: '[]',
};

function ArticleTab() {
    const [form, setForm] = useState(EMPTY_FORM);
    const [trang, setTrang] = useState(0);
    const [soLuong, setSoLuong] = useState(10);
    const create = useApi();
    const list = useApi();

    const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
    const orNull = (v) => (v && v.trim() !== '' ? v : null);

    const handleCreate = () => {
        if (!form.tenVanBan.trim() || !form.url.trim()) {
            create.setError('Tên văn bản và URL là bắt buộc');
            return;
        }
        let vbvb, vbtp;
        try {
            vbvb = JSON.parse(form.vanBan_VanBans || '[]');
            vbtp = JSON.parse(form.vanBan_ThanPhans || '[]');
        } catch {
            create.setError('Hai ô danh sách quan hệ phải là JSON hợp lệ, ví dụ []');
            return;
        }
        const body = {
            id: orNull(form.id),
            noiDung: orNull(form.noiDung),
            tenVanBan: form.tenVanBan,
            url: form.url,
            soHieu: orNull(form.soHieu),
            nganh: orNull(form.nganh),
            linhVuc: orNull(form.linhVuc),
            chucDanh: orNull(form.chucDanh),
            loaiVanBan: orNull(form.loaiVanBan),
            tinhTrangHieuLuc: orNull(form.tinhTrangHieuLuc),
            ngayBanHanh: orNull(form.ngayBanHanh),
            ngayCoHieuLuc: orNull(form.ngayCoHieuLuc),
            ngayHetHieuLuc: orNull(form.ngayHetHieuLuc),
            coQuanBanHanh: orNull(form.coQuanBanHanh),
            nguoiKy: orNull(form.nguoiKy),
            vanBan_VanBans: vbvb,
            vanBan_ThanPhans: vbtp,
        };
        create.run(() => callApi('/api/Article', { method: 'POST', body }));
    };

    const loadList = (page) => {
        setTrang(page);
        list.run(async () => {
            const res = await callApi(`/api/Article?trang=${page}&soLuong=${soLuong}`);
            return res;
        });
    };

    // Spring Page: { content: [...], totalPages, totalElements, ... }
    const rows = list.data?.content ?? null;

    return (
        <>
            <section className="card">
                <h2>Tạo văn bản mới</h2>
                <div className="grid">
                    <label>Tên văn bản *<input value={form.tenVanBan} onChange={set('tenVanBan')} /></label>
                    <label>URL *<input value={form.url} onChange={set('url')} /></label>
                    <label>Mã (id)<input value={form.id} onChange={set('id')} /></label>
                    <label>Số hiệu<input value={form.soHieu} onChange={set('soHieu')} /></label>
                    <label>Ngành<input value={form.nganh} onChange={set('nganh')} /></label>
                    <label>Lĩnh vực<input value={form.linhVuc} onChange={set('linhVuc')} /></label>
                    <label>Chức danh<input value={form.chucDanh} onChange={set('chucDanh')} /></label>
                    <label>Loại văn bản<input value={form.loaiVanBan} onChange={set('loaiVanBan')} /></label>
                    <label>Tình trạng hiệu lực<input value={form.tinhTrangHieuLuc} onChange={set('tinhTrangHieuLuc')} /></label>
                    <label>Cơ quan ban hành<input value={form.coQuanBanHanh} onChange={set('coQuanBanHanh')} /></label>
                    <label>Người ký<input value={form.nguoiKy} onChange={set('nguoiKy')} /></label>
                    <label>Ngày ban hành<input type="date" value={form.ngayBanHanh} onChange={set('ngayBanHanh')} /></label>
                    <label>Ngày có hiệu lực<input type="date" value={form.ngayCoHieuLuc} onChange={set('ngayCoHieuLuc')} /></label>
                    <label>Ngày hết hiệu lực<input type="date" value={form.ngayHetHieuLuc} onChange={set('ngayHetHieuLuc')} /></label>
                </div>
                <label>Nội dung
                    <textarea rows={8} value={form.noiDung} onChange={set('noiDung')} />
                </label>
                <details>
                    <summary>Nâng cao: quan hệ văn bản (JSON)</summary>
                    <label>vanBan_VanBans
                        <textarea rows={3} value={form.vanBan_VanBans} onChange={set('vanBan_VanBans')} />
                    </label>
                    <label>vanBan_ThanPhans
                        <textarea rows={3} value={form.vanBan_ThanPhans} onChange={set('vanBan_ThanPhans')} />
                    </label>
                </details>
                <button onClick={handleCreate} disabled={create.loading}>Tạo văn bản</button>
                <Result {...create} />
            </section>

            <section className="card">
                <h2>Danh sách văn bản</h2>
                <div className="row">
                    <label>Số lượng / trang
                        <input type="number" min="1" value={soLuong}
                               onChange={(e) => setSoLuong(Number(e.target.value) || 10)} />
                    </label>
                    <button onClick={() => loadList(0)} disabled={list.loading}>Tải danh sách</button>
                </div>
                {list.loading && <p className="muted">Đang xử lý...</p>}
                {list.error && <p className="error">{list.error}</p>}
                {rows && (
                    <>
                        <Result data={rows} />
                        <div className="row pager">
                            <button disabled={trang <= 0 || list.loading} onClick={() => loadList(trang - 1)}>‹ Trước</button>
                            <span>Trang {trang + 1} / {list.data.totalPages ?? '?'}</span>
                            <button
                                disabled={list.loading || (list.data.totalPages !== undefined && trang + 1 >= list.data.totalPages)}
                                onClick={() => loadList(trang + 1)}>Sau ›</button>
                        </div>
                    </>
                )}
            </section>
        </>
    );
}

/* ================= TAB 2: Thành phần (ArticleComponentApi) ================= */
function ComponentTab() {
    const [id, setId] = useState('');
    const api = useApi();

    const needId = (fn) => () => {
        if (!id.trim()) return api.setError('Vui lòng nhập id');
        api.run(fn);
    };
    const q = () => encodeURIComponent(id);

    return (
        <section className="card">
            <h2>Thành phần văn bản</h2>
            <label>Id (mã văn bản hoặc thành phần)
                <input value={id} onChange={(e) => setId(e.target.value)} />
            </label>

            <div className="btns">
                <button onClick={needId(() => callApi(`/api/ArticleComponent/${q()}/components`, { method: 'POST' }))}>
                    Phân tích cấu trúc
                </button>
                <button onClick={needId(() => callApi(`/api/ArticleComponent/get?id=${q()}`))}>Lấy (get)</button>
                <button onClick={needId(() => callApi(`/api/ArticleComponent/getParents?id=${q()}`))}>Cha (getParents)</button>
                <button onClick={needId(() => callApi(`/api/ArticleComponent/getChilds?id=${q()}`))}>Con (getChilds)</button>
                <button onClick={needId(() => callApi(`/api/ArticleComponent/getFull?id=${q()}`))}>Đầy đủ (getFull)</button>
            </div>

            <hr />
            <p className="muted">Hai thao tác dưới đây không cần id và có thể chạy lâu:</p>
            <div className="btns">
                <button className="secondary"
                        onClick={() => api.run(() => callApi('/api/ArticleComponent/merge-embedding', { method: 'POST' }))}>
                    Merge embedding
                </button>
                <button className="secondary"
                        onClick={() => api.run(() => callApi('/api/ArticleComponent/re-embed', { method: 'POST' }))}>
                    Tạo lại embedding
                </button>
            </div>

            <Result {...api} />
        </section>
    );
}

/* ================= TAB 3: Tìm kiếm (FindApi) ================= */
function FindTab() {
    const [q, setQ] = useState('');
    const [k, setK] = useState(5);
    const api = useApi();

    const handleFind = () => {
        if (!q.trim()) return api.setError('Vui lòng nhập câu hỏi');
        api.run(() => callApi(`/api/Find?q=${encodeURIComponent(q)}&k=${k}`));
    };

    return (
        <section className="card">
            <h2>Tìm thành phần pháp lý liên quan</h2>
            <textarea rows={3} placeholder="Nhập câu hỏi / truy vấn..."
                      value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="row">
                <label>Số kết quả (k)
                    <input type="number" min="1" value={k}
                           onChange={(e) => setK(Number(e.target.value) || 5)} />
                </label>
                <button onClick={handleFind} disabled={api.loading}>Tìm kiếm</button>
            </div>
            <Result {...api} />
        </section>
    );
}

/* ================= TAB 4: NER (NerController) ================= */
function NerTab() {
    const [text, setText] = useState('');
    const [id, setId] = useState('');
    const api = useApi();

    return (
        <section className="card">
            <h2>Trích xuất thực thể (NER)</h2>
            <textarea rows={6} placeholder="Nhập văn bản cần trích xuất..."
                      value={text} onChange={(e) => setText(e.target.value)} />
            <button disabled={api.loading} onClick={() => {
                if (!text.trim()) return api.setError('Vui lòng nhập văn bản');
                api.run(() => callApi('/api/ner/extract', { method: 'POST', body: text, asText: true }));
            }}>Trích xuất</button>

            <hr />
            <div className="row">
                <input placeholder="Id thành phần" value={id} onChange={(e) => setId(e.target.value)} />
                <button disabled={api.loading} onClick={() => {
                    if (!id.trim()) return api.setError('Vui lòng nhập id');
                    api.run(() => callApi(`/api/ner/getNER?id=${encodeURIComponent(id)}`));
                }}>Lấy NER theo id</button>
            </div>
            <Result {...api} />
        </section>
    );
}

/* ================= TAB 5: Neo4j (Neo4jCheckController) ================= */
function Neo4jTab() {
    const api = useApi();
    return (
        <section className="card">
            <h2>Kiểm tra kết nối Neo4j</h2>
            <button disabled={api.loading} onClick={() => api.run(() => callApi('/api/neo4j/check'))}>
                Kiểm tra
            </button>
            <Result {...api} />
        </section>
    );
}

/* ================= App ================= */
const TABS = [
    { key: 'article', label: 'Văn bản', Comp: ArticleTab },
    { key: 'component', label: 'Thành phần', Comp: ComponentTab },
    { key: 'find', label: 'Tìm kiếm', Comp: FindTab },
    { key: 'ner', label: 'NER', Comp: NerTab },
    { key: 'neo4j', label: 'Neo4j', Comp: Neo4jTab },
];

function App() {
    const [tab, setTab] = useState('article');
    const Active = TABS.find((t) => t.key === tab).Comp;

    return (
        <div className="container">
            <h1>ContextualLaw</h1>
            <nav className="tabs">
                {TABS.map((t) => (
                    <button key={t.key}
                            className={t.key === tab ? 'tab active' : 'tab'}
                            onClick={() => setTab(t.key)}>
                        {t.label}
                    </button>
                ))}
            </nav>
            <Active />
        </div>
    );
}

export default App;