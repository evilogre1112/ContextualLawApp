
import { useState } from 'react';
import './App.css';

const API = 'http://localhost:8080';

// ==========================================
// 1. HÀM GỌI API DÙNG CHUNG
// ==========================================

async function callApi(
    path,
    { method = 'GET', body, asText = false } = {}
) {
    const options = { method };

    if (body !== undefined) {
        options.headers = {
            'Content-Type': asText
                ? 'text/plain; charset=UTF-8'
                : 'application/json',
        };

        options.body = asText
            ? body
            : JSON.stringify(body);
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
        const msg =
            (data && (data.error || data.message)) ||
            `Lỗi ${res.status}`;

        throw new Error(msg);
    }

    return data;
}

// ==========================================
// 2. CUSTOM HOOK QUẢN LÝ API
// ==========================================

function useApi() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const run = async (fn) => {
        setLoading(true);
        setError('');

        try {
            const result = await fn();
            setData(result);
        } catch (e) {
            setData(null);
            setError(e.message);
        } finally {
            setLoading(false);
        }
    };

    return {
        data,
        loading,
        error,
        run,
        setError,
    };
}

// ==========================================
// 3. HÀM HIỂN THỊ DỮ LIỆU
// ==========================================

function cell(v) {
    if (v === null || v === undefined) {
        return '';
    }

    const s =
        typeof v === 'object'
            ? JSON.stringify(v)
            : String(v);

    return s.length > 80
        ? s.slice(0, 80) + '…'
        : s;
}

function Result({ data, loading, error }) {
    if (loading) {
        return <p className="muted">Đang xử lý...</p>;
    }

    if (error) {
        return <p className="error">{error}</p>;
    }

    if (data === null || data === undefined) {
        return null;
    }

    const isTable =
        Array.isArray(data) &&
        data.length > 0 &&
        typeof data[0] === 'object';

    if (isTable) {
        const columns = Object.keys(data[0]);

        return (
            <div className="table-wrap">
                <table>
                    <thead>
                    <tr>
                        {columns.map((col) => (
                            <th key={col}>{col}</th>
                        ))}
                    </tr>
                    </thead>

                    <tbody>
                    {data.map((item, index) => (
                        <tr key={index}>
                            {columns.map((col) => (
                                <td key={col}>{cell(item[col])}</td>
                            ))}
                        </tr>
                    ))}
                    </tbody>
                </table>
            </div>
        );
    }

    if (Array.isArray(data) && data.length === 0) {
        return <p className="muted">Không có kết quả.</p>;
    }

    return (
        <pre className="json">
      {JSON.stringify(data, null, 2)}
    </pre>
    );
}

// ==========================================
// 4. FORM MẶC ĐỊNH CỦA VĂN BẢN
// ==========================================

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

// ==========================================
// 5. TAB QUẢN LÝ VĂN BẢN
// ==========================================

function ArticleTab() {
    const [form, setForm] = useState(EMPTY_FORM);
    const [page, setPage] = useState(0);
    const [soLuong, setSoLuong] = useState(10);

    const api = useApi();

    const update = (key, value) => {
        setForm((prev) => ({
            ...prev,
            [key]: value,
        }));
    };

    const createArticle = async () => {
        if (!form.tenVanBan.trim()) {
            api.setError('Vui lòng nhập tên văn bản.');
            return;
        }

        if (!form.url.trim()) {
            api.setError('Vui lòng nhập URL văn bản.');
            return;
        }

        let vanBan_VanBans;
        let vanBan_ThanPhans;

        try {
            vanBan_VanBans = JSON.parse(
                form.vanBan_VanBans || '[]'
            );

            vanBan_ThanPhans = JSON.parse(
                form.vanBan_ThanPhans || '[]'
            );
        } catch {
            api.setError(
                'Hai trường quan hệ phải là JSON hợp lệ.'
            );
            return;
        }

        const payload = {
            ...form,
            vanBan_VanBans,
            vanBan_ThanPhans,
        };

        delete payload.id;

        await api.run(() =>
            callApi('/api/Article', {
                method: 'POST',
                body: payload,
            })
        );

        setForm(EMPTY_FORM);
    };

    const loadArticles = async () => {
        await api.run(() =>
            callApi(
                `/api/Article?trang=${page}&soLuong=${soLuong}`
            )
        );
    };

    const articleData = api.data?.content || [];
    const totalPages = api.data?.totalPages || 0;
    const totalElements = api.data?.totalElements || 0;

    return (
        <section className="card">
            <h2>Quản lý văn bản pháp luật</h2>

            <h3>Thêm văn bản mới</h3>

            <div className="grid">
                {[
                    ['tenVanBan', 'Tên văn bản'],
                    ['url', 'URL văn bản'],
                    ['soHieu', 'Số hiệu'],
                    ['nganh', 'Ngành'],
                    ['linhVuc', 'Lĩnh vực'],
                    ['chucDanh', 'Chức danh'],
                    ['loaiVanBan', 'Loại văn bản'],
                    ['tinhTrangHieuLuc', 'Tình trạng hiệu lực'],
                    ['ngayBanHanh', 'Ngày ban hành'],
                    ['ngayCoHieuLuc', 'Ngày có hiệu lực'],
                    ['ngayHetHieuLuc', 'Ngày hết hiệu lực'],
                    ['coQuanBanHanh', 'Cơ quan ban hành'],
                    ['nguoiKy', 'Người ký'],
                ].map(([key, label]) => (
                    <label key={key}>
                        {label}
                        <input
                            value={form[key]}
                            onChange={(e) =>
                                update(key, e.target.value)
                            }
                            placeholder={`Nhập ${label.toLowerCase()}`}
                        />
                    </label>
                ))}
            </div>

            <label>
                Nội dung văn bản
                <textarea
                    rows="4"
                    value={form.noiDung}
                    onChange={(e) =>
                        update('noiDung', e.target.value)
                    }
                    placeholder="Nhập nội dung văn bản..."
                />
            </label>

            <label>
                Danh sách văn bản liên quan (JSON)
                <textarea
                    rows="3"
                    value={form.vanBan_VanBans}
                    onChange={(e) =>
                        update('vanBan_VanBans', e.target.value)
                    }
                />
            </label>

            <label>
                Danh sách thành phần (JSON)
                <textarea
                    rows="3"
                    value={form.vanBan_ThanPhans}
                    onChange={(e) =>
                        update('vanBan_ThanPhans', e.target.value)
                    }
                />
            </label>

            <div className="btns">
                <button
                    className="btn-primary"
                    onClick={createArticle}
                >
                    Thêm văn bản
                </button>

                <button
                    className="btn-secondary"
                    onClick={() => setForm(EMPTY_FORM)}
                >
                    Xóa biểu mẫu
                </button>
            </div>

            <Result
                data={api.data}
                loading={api.loading}
                error={api.error}
            />

            <hr />

            <h3>Danh sách văn bản</h3>

            <div className="row">
                <label>
                    Số lượng mỗi trang
                    <select
                        value={soLuong}
                        onChange={(e) =>
                            setSoLuong(Number(e.target.value))
                        }
                    >
                        <option value={5}>5</option>
                        <option value={10}>10</option>
                        <option value={20}>20</option>
                        <option value={50}>50</option>
                    </select>
                </label>

                <button
                    className="btn-primary"
                    onClick={loadArticles}
                >
                    Tải danh sách
                </button>
            </div>

            {articleData.length > 0 && (
                <>
                    <div className="table-wrap">
                        <table>
                            <thead>
                            <tr>
                                <th>STT</th>
                                <th>Số hiệu</th>
                                <th>Tên văn bản</th>
                                <th>Loại văn bản</th>
                                <th>Tình trạng</th>
                            </tr>
                            </thead>

                            <tbody>
                            {articleData.map((item, index) => (
                                <tr key={item.id ?? index}>
                                    <td>{index + 1}</td>
                                    <td>{item.soHieu}</td>
                                    <td>{item.tenVanBan}</td>
                                    <td>{item.loaiVanBan}</td>
                                    <td>{item.tinhTrangHieuLuc}</td>
                                </tr>
                            ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="pagination">
                        <button
                            className="btn-secondary"
                            disabled={page <= 0}
                            onClick={() =>
                                setPage((prev) => prev - 1)
                            }
                        >
                            Trang trước
                        </button>

                        <span>
              Trang {page + 1} / {totalPages || 1}
                            {' '}({totalElements} văn bản)
            </span>

                        <button
                            className="btn-secondary"
                            disabled={
                                totalPages === 0 ||
                                page >= totalPages - 1
                            }
                            onClick={() =>
                                setPage((prev) => prev + 1)
                            }
                        >
                            Trang sau
                        </button>

                        <button
                            className="btn-primary"
                            onClick={loadArticles}
                        >
                            Tải trang
                        </button>
                    </div>
                </>
            )}

            {articleData.length === 0 && (
                <p className="muted">
                    Nhấn "Tải danh sách" để xem văn bản.
                </p>
            )}
        </section>
    );
}

// ==========================================
// 6. TAB THÀNH PHẦN VĂN BẢN
// ==========================================

function ComponentTab() {
    const [id, setId] = useState('');
    const [parentId, setParentId] = useState('');
    const [payload, setPayload] = useState('{}');

    const api = useApi();

    const run = (path) => {
        api.run(() => callApi(path));
    };

    const post = (path, body) => {
        api.run(() =>
            callApi(path, {
                method: 'POST',
                body,
            })
        );
    };

    return (
        <section className="card">
            <h2>Quản lý thành phần văn bản</h2>

            <label>
                ID văn bản / thành phần
                <input
                    value={id}
                    onChange={(e) => setId(e.target.value)}
                    placeholder="Nhập ID..."
                />
            </label>

            <label>
                ID thành phần cha
                <input
                    value={parentId}
                    onChange={(e) =>
                        setParentId(e.target.value)
                    }
                    placeholder="Nhập ID cha..."
                />
            </label>

            <label>
                Dữ liệu JSON
                <textarea
                    rows="4"
                    value={payload}
                    onChange={(e) =>
                        setPayload(e.target.value)
                    }
                />
            </label>

            <div className="btns">
                <button
                    className="btn-primary"
                    onClick={() =>
                        run(`/api/ArticleComponent/get?id=${encodeURIComponent(id)}`)
                    }
                >
                    Lấy thành phần
                </button>

                <button
                    className="btn-secondary"
                    onClick={() =>
                        run(`/api/ArticleComponent/getParents?id=${encodeURIComponent(id)}`)
                    }
                >
                    Lấy thành phần cha
                </button>

                <button
                    className="btn-secondary"
                    onClick={() =>
                        run(`/api/ArticleComponent/getChilds?id=${encodeURIComponent(id)}`)
                    }
                >
                    Lấy thành phần con
                </button>

                <button
                    className="btn-secondary"
                    onClick={() =>
                        run(`/api/ArticleComponent/getFull?id=${encodeURIComponent(id)}`)
                    }
                >
                    Lấy đầy đủ
                </button>

                <button
                    className="btn-primary"
                    onClick={() => {
                        try {
                            post(
                                `/api/ArticleComponent/${encodeURIComponent(id)}/components`,
                                JSON.parse(payload)
                            );
                        } catch {
                            api.setError('JSON không hợp lệ.');
                        }
                    }}
                >
                    Thêm thành phần
                </button>

                <button
                    className="btn-secondary"
                    onClick={() =>
                        post('/api/ArticleComponent/merge-embedding', {})
                    }
                >
                    Merge Embedding
                </button>

                <button
                    className="btn-secondary"
                    onClick={() =>
                        post('/api/ArticleComponent/re-embed', {})
                    }
                >
                    Re-embed
                </button>
            </div>

            <Result
                data={api.data}
                loading={api.loading}
                error={api.error}
            />
        </section>
    );
}

// ==========================================
// 7. TAB TÌM KIẾM PHÁP LUẬT
// ==========================================

function FindTab() {
    const [q, setQ] = useState('');
    const [k, setK] = useState(5);

    const api = useApi();

    const search = () => {
        if (!q.trim()) {
            api.setError('Vui lòng nhập nội dung tìm kiếm.');
            return;
        }

        api.run(() =>
            callApi(
                `/api/Find?q=${encodeURIComponent(q)}&k=${k}`
            )
        );
    };

    return (
        <section className="card">
            <h2>Tìm kiếm văn bản pháp luật</h2>

            <label>
                Nội dung tìm kiếm
                <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Nhập từ khóa hoặc nội dung cần tìm..."
                />
            </label>

            <label>
                Số kết quả
                <select
                    value={k}
                    onChange={(e) => setK(Number(e.target.value))}
                >
                    <option value={5}>5 kết quả</option>
                    <option value={10}>10 kết quả</option>
                    <option value={20}>20 kết quả</option>
                </select>
            </label>

            <button
                className="btn-primary"
                onClick={search}
            >
                Tìm kiếm
            </button>

            <Result
                data={api.data}
                loading={api.loading}
                error={api.error}
            />
        </section>
    );
}

// ==========================================
// 8. TAB NHẬN DIỆN THỰC THỂ NER
// ==========================================

function NerTab() {
    const [text, setText] = useState('');
    const [id, setId] = useState('');

    const api = useApi();

    const extract = () => {
        if (!text.trim()) {
            api.setError('Vui lòng nhập nội dung.');
            return;
        }

        api.run(() =>
            callApi('/api/ner/extract', {
                method: 'POST',
                body: text,
                asText: true,
            })
        );
    };

    const getNER = () => {
        if (!id.trim()) {
            api.setError('Vui lòng nhập ID.');
            return;
        }

        api.run(() =>
            callApi(
                `/api/ner/getNER?id=${encodeURIComponent(id)}`
            )
        );
    };

    return (
        <section className="card">
            <h2>Nhận diện thực thể pháp luật (NER)</h2>

            <label>
                Nội dung cần phân tích
                <textarea
                    rows="7"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Nhập nội dung văn bản pháp luật..."
                />
            </label>

            <button
                className="btn-primary"
                onClick={extract}
            >
                Phân tích NER
            </button>

            <hr />

            <h3>Tra cứu kết quả NER</h3>

            <label>
                ID văn bản
                <input
                    value={id}
                    onChange={(e) => setId(e.target.value)}
                    placeholder="Nhập ID..."
                />
            </label>

            <button
                className="btn-secondary"
                onClick={getNER}
            >
                Lấy kết quả NER
            </button>

            <Result
                data={api.data}
                loading={api.loading}
                error={api.error}
            />
        </section>
    );
}

// ==========================================
// 9. TAB KIỂM TRA NEO4J
// ==========================================

function Neo4jTab() {
    const api = useApi();

    return (
        <section className="card">
            <h2>Kiểm tra kết nối Neo4j</h2>

            <p>
                Chức năng này giúp kiểm tra trạng thái kết nối
                giữa hệ thống và cơ sở dữ liệu đồ thị Neo4j.
            </p>

            <button
                className="btn-primary"
                onClick={() =>
                    api.run(() => callApi('/api/neo4j/check'))
                }
            >
                Kiểm tra kết nối
            </button>

            <Result
                data={api.data}
                loading={api.loading}
                error={api.error}
            />
        </section>
    );
}

// ==========================================
// 10. TRANG CHỦ
// ==========================================

function HomeTab({ onNavigate }) {
    const [keyword, setKeyword] = useState('');
    const [results, setResults] = useState(null);
    const [documents, setDocuments] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const search = async () => {
        if (!keyword.trim()) {
            setError('Vui lòng nhập từ khóa tìm kiếm.');
            return;
        }

        setLoading(true);
        setError('');

        try {
            const data = await callApi(
                `/api/Find?q=${encodeURIComponent(keyword)}&k=5`
            );

            setResults(data);
        } catch (e) {
            setError(e.message);
            setResults(null);
        } finally {
            setLoading(false);
        }
    };

    const loadLatest = async () => {
        setLoading(true);
        setError('');

        try {
            const data = await callApi(
                '/api/Article?trang=0&soLuong=5'
            );

            setDocuments(data?.content ?? []);
        } catch (e) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <section className="hero">
                <div className="hero-content">
                    <p className="hero-label">
                        TRA CỨU PHÁP LUẬT TRỰC TUYẾN
                    </p>

                    <h2>
                        CƠ SỞ DỮ LIỆU PHÁP LUẬT
                    </h2>

                    <p>
                        Tra cứu, tìm kiếm và khai thác thông tin
                        văn bản pháp luật một cách nhanh chóng.
                    </p>

                    <div className="home-search">
                        <input
                            value={keyword}
                            onChange={(e) =>
                                setKeyword(e.target.value)
                            }
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') search();
                            }}
                            placeholder="Nhập từ khóa, tên văn bản hoặc nội dung..."
                        />

                        <button onClick={search}>
                            TÌM KIẾM
                        </button>
                    </div>
                </div>
            </section>

            <div className="home-layout">
                <section className="card">
                    <div className="section-heading">
                        <h2>Kết quả tìm kiếm</h2>
                    </div>

                    {loading && (
                        <p className="muted">Đang xử lý...</p>
                    )}

                    {error && (
                        <p className="error">{error}</p>
                    )}

                    {!loading && !error && !results && (
                        <p className="muted">
                            Nhập từ khóa phía trên để bắt đầu tra cứu.
                        </p>
                    )}

                    {results !== null && (
                        <Result data={results} />
                    )}
                </section>

                <aside className="card quick-card">
                    <h2>Truy cập nhanh</h2>

                    <button onClick={() => onNavigate('article')}>
                        Quản lý văn bản
                    </button>

                    <button onClick={() => onNavigate('component')}>
                        Thành phần văn bản
                    </button>

                    <button onClick={() => onNavigate('find')}>
                        Tìm kiếm pháp luật
                    </button>

                    <button onClick={() => onNavigate('ner')}>
                        Nhận diện thực thể NER
                    </button>

                    <button onClick={() => onNavigate('neo4j')}>
                        Kiểm tra Neo4j
                    </button>
                </aside>
            </div>

            <section className="card recent-card">
                <div className="section-heading">
                    <h2>Văn bản pháp luật mới nhất</h2>

                    <button
                        className="btn-primary"
                        onClick={loadLatest}
                    >
                        Tải văn bản
                    </button>
                </div>

                {documents.length > 0 ? (
                    <div className="table-wrap">
                        <table>
                            <thead>
                            <tr>
                                <th>STT</th>
                                <th>Số hiệu</th>
                                <th>Tên văn bản</th>
                                <th>Loại văn bản</th>
                                <th>Cơ quan ban hành</th>
                            </tr>
                            </thead>

                            <tbody>
                            {documents.map((item, index) => (
                                <tr key={item.id ?? index}>
                                    <td>{index + 1}</td>
                                    <td>{item.soHieu}</td>
                                    <td>{item.tenVanBan}</td>
                                    <td>{item.loaiVanBan}</td>
                                    <td>{item.coQuanBanHanh}</td>
                                </tr>
                            ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <p className="muted">
                        Nhấn "Tải văn bản" để xem danh sách.
                    </p>
                )}
            </section>
        </>
    );
}

// ==========================================
// 11. DANH SÁCH MENU
// ==========================================

const TABS = [
    { key: 'home', label: 'TRANG CHỦ' },
    { key: 'article', label: 'VĂN BẢN' },
    { key: 'component', label: 'THÀNH PHẦN' },
    { key: 'find', label: 'TÌM KIẾM' },
    { key: 'ner', label: 'NER' },
    { key: 'neo4j', label: 'NEO4J' },
];

// ==========================================
// 12. COMPONENT APP CHÍNH
// ==========================================

function App() {
    const [tab, setTab] = useState('home');

    const renderContent = () => {
        switch (tab) {
            case 'home':
                return <HomeTab onNavigate={setTab} />;

            case 'article':
                return <ArticleTab />;

            case 'component':
                return <ComponentTab />;

            case 'find':
                return <FindTab />;

            case 'ner':
                return <NerTab />;

            case 'neo4j':
                return <Neo4jTab />;

            default:
                return <HomeTab onNavigate={setTab} />;
        }
    };

    return (
        <div className="website">
            <header className="site-header">
                <div className="header-inner">
                    <div className="brand">
                        <div className="brand-icon">⚖</div>

                        <div>
                            <h1>CONTEXTUALLAW</h1>
                            <p>HỆ THỐNG CƠ SỞ DỮ LIỆU PHÁP LUẬT</p>
                        </div>
                    </div>
                </div>
            </header>

            <nav className="main-nav">
                <div className="nav-inner">
                    {TABS.map((item) => (
                        <button
                            key={item.key}
                            className={
                                tab === item.key
                                    ? 'nav-item active'
                                    : 'nav-item'
                            }
                            onClick={() => setTab(item.key)}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            </nav>

            <main className="container">
                {renderContent()}
            </main>

            <footer className="site-footer">
                <h3>CONTEXTUALLAW</h3>

                <p>
                    Hệ thống hỗ trợ tra cứu và khai thác dữ liệu pháp luật
                </p>

                <p>© 2026 ContextualLaw</p>
            </footer>
        </div>
    );
}

export default App;
