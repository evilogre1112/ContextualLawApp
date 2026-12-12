
import { useEffect, useState } from 'react';
import './App.css';

const API = 'http://localhost:8080';

// ==========================================
// 1. HÀM GỌI BACKEND
// ==========================================

async function callApi(path, options = {}) {
    const {
        method = 'GET',
        body,
        textBody = false
    } = options;

    const headers = {};

    if (body !== undefined) {
        headers['Content-Type'] = textBody
            ? 'text/plain; charset=UTF-8'
            : 'application/json';
    }

    const response = await fetch(`${API}${path}`, {
        method,
        headers,
        body: body === undefined
            ? undefined
            : textBody
                ? body
                : JSON.stringify(body)
    });

    const responseText = await response.text();

    let data = null;

    if (responseText) {
        try {
            data = JSON.parse(responseText);
        } catch {
            data = responseText;
        }
    }

    if (!response.ok) {
        const message =
            data?.message ||
            data?.error ||
            (typeof data === 'string' ? data : null) ||
            `Lỗi HTTP ${response.status}`;

        throw new Error(message);
    }

    return data;
}

// ==========================================
// 2. COMPONENT HIỂN THỊ KẾT QUẢ CHUNG
// ==========================================

function Result({ data, loading, error }) {
    if (loading) {
        return <p className="muted">Đang tải dữ liệu...</p>;
    }

    if (error) {
        return <p className="error">{error}</p>;
    }

    if (data === null || data === undefined) {
        return null;
    }

    if (Array.isArray(data) && data.length === 0) {
        return <p className="muted">Không có dữ liệu.</p>;
    }

    if (Array.isArray(data) && typeof data[0] === 'object') {
        const columns = Object.keys(data[0]);

        return (
            <div className="table-wrap">
                <table>
                    <thead>
                    <tr>
                        {columns.map((key) => (
                            <th key={key}>{key}</th>
                        ))}
                    </tr>
                    </thead>

                    <tbody>
                    {data.map((item, index) => (
                        <tr key={item.id ?? index}>
                            {columns.map((key) => (
                                <td key={key}>
                                    {typeof item[key] === 'object'
                                        ? JSON.stringify(item[key])
                                        : String(item[key] ?? '')}
                                </td>
                            ))}
                        </tr>
                    ))}
                    </tbody>
                </table>
            </div>
        );
    }

    return (
        <pre className="json">
            {typeof data === 'object'
                ? JSON.stringify(data, null, 2)
                : String(data)}
        </pre>
    );
}

// ==========================================
// 3. FORM VĂN BẢN
// ==========================================

const EMPTY_FORM = {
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
    vanBan_VanBans: '[]'
};

// ==========================================
// 4. QUẢN LÝ VĂN BẢN
// ==========================================

function ArticleTab() {
    const [form, setForm] = useState(EMPTY_FORM);
    const [documents, setDocuments] = useState([]);
    const [page, setPage] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [totalElements, setTotalElements] = useState(0);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    const soLuong = 10;

    function updateForm(event) {
        const { name, value } = event.target;

        setForm((previous) => ({
            ...previous,
            [name]: value
        }));
    }

    async function loadArticles(currentPage = page) {
        try {
            setLoading(true);
            setError('');

            const data = await callApi(
                `/api/Article?trang=${currentPage}&soLuong=${soLuong}`
            );

            setDocuments(data?.content ?? []);
            setTotalPages(data?.totalPages ?? 0);
            setTotalElements(data?.totalElements ?? 0);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadArticles(0);
    }, []);

    async function createArticle(event) {
        event.preventDefault();

        setError('');
        setMessage('');

        if (!form.tenVanBan.trim()) {
            setError('Vui lòng nhập tên văn bản.');
            return;
        }

        if (!form.url.trim()) {
            setError('Vui lòng nhập URL văn bản.');
            return;
        }

        let vanBanVanBans;

        try {
            vanBanVanBans = JSON.parse(form.vanBan_VanBans || '[]');

            if (!Array.isArray(vanBanVanBans)) {
                throw new Error();
            }
        } catch {
            setError('Trường quan hệ văn bản phải là một mảng JSON hợp lệ.');
            return;
        }

        const payload = {
            ...form,
            vanBan_VanBans: vanBanVanBans,

            // Không hiển thị trường này trên giao diện,
            // nhưng vẫn giữ thuộc tính trong payload gửi Backend.
            vanBan_ThanPhans: []
        };

        delete payload.id;
        delete payload.vanBan_VanBansText;

        try {
            setSaving(true);

            await callApi('/api/Article', {
                method: 'POST',
                body: payload
            });

            setMessage('Thêm văn bản thành công!');
            setForm(EMPTY_FORM);
            setPage(0);
            await loadArticles(0);
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    }

    return (
        <div>
            <section className="card">
                <h2>Thêm văn bản pháp luật</h2>

                <form onSubmit={createArticle}>
                    <div className="grid">
                        <label>
                            Tên văn bản *
                            <input
                                name="tenVanBan"
                                value={form.tenVanBan}
                                onChange={updateForm}
                                placeholder="Nhập tên văn bản"
                                required
                            />
                        </label>

                        <label>
                            URL văn bản *
                            <input
                                name="url"
                                value={form.url}
                                onChange={updateForm}
                                placeholder="https://..."
                                required
                            />
                        </label>

                        <label>
                            Số hiệu
                            <input
                                name="soHieu"
                                value={form.soHieu}
                                onChange={updateForm}
                            />
                        </label>

                        <label>
                            Ngành
                            <input
                                name="nganh"
                                value={form.nganh}
                                onChange={updateForm}
                            />
                        </label>

                        <label>
                            Lĩnh vực
                            <input
                                name="linhVuc"
                                value={form.linhVuc}
                                onChange={updateForm}
                            />
                        </label>

                        <label>
                            Chức danh
                            <input
                                name="chucDanh"
                                value={form.chucDanh}
                                onChange={updateForm}
                            />
                        </label>

                        <label>
                            Loại văn bản
                            <input
                                name="loaiVanBan"
                                value={form.loaiVanBan}
                                onChange={updateForm}
                            />
                        </label>

                        <label>
                            Tình trạng hiệu lực
                            <input
                                name="tinhTrangHieuLuc"
                                value={form.tinhTrangHieuLuc}
                                onChange={updateForm}
                            />
                        </label>

                        <label>
                            Ngày ban hành
                            <input
                                type="date"
                                name="ngayBanHanh"
                                value={form.ngayBanHanh}
                                onChange={updateForm}
                            />
                        </label>

                        <label>
                            Ngày có hiệu lực
                            <input
                                type="date"
                                name="ngayCoHieuLuc"
                                value={form.ngayCoHieuLuc}
                                onChange={updateForm}
                            />
                        </label>

                        <label>
                            Ngày hết hiệu lực
                            <input
                                type="date"
                                name="ngayHetHieuLuc"
                                value={form.ngayHetHieuLuc}
                                onChange={updateForm}
                            />
                        </label>

                        <label>
                            Cơ quan ban hành
                            <input
                                name="coQuanBanHanh"
                                value={form.coQuanBanHanh}
                                onChange={updateForm}
                            />
                        </label>

                        <label>
                            Người ký
                            <input
                                name="nguoiKy"
                                value={form.nguoiKy}
                                onChange={updateForm}
                            />
                        </label>
                    </div>

                    <label>
                        Nội dung văn bản
                        <textarea
                            name="noiDung"
                            rows="5"
                            value={form.noiDung}
                            onChange={updateForm}
                            placeholder="Nhập nội dung văn bản..."
                        />
                    </label>

                    <label>
                        Quan hệ với văn bản khác (JSON)
                        <textarea
                            name="vanBan_VanBans"
                            rows="4"
                            value={form.vanBan_VanBans}
                            onChange={updateForm}
                        />
                    </label>

                    {error && <p className="error">{error}</p>}
                    {message && <p className="muted">{message}</p>}

                    <div className="btns">
                        <button type="submit" disabled={saving}>
                            {saving ? 'Đang lưu...' : 'Thêm văn bản'}
                        </button>

                        <button
                            type="button"
                            className="secondary"
                            onClick={() => {
                                setForm(EMPTY_FORM);
                                setError('');
                                setMessage('');
                            }}
                        >
                            Làm mới biểu mẫu
                        </button>
                    </div>
                </form>
            </section>

            <section className="card">
                <div className="section-heading">
                    <h2>Danh sách văn bản</h2>

                    <button
                        type="button"
                        onClick={() => loadArticles(page)}
                    >
                        Làm mới
                    </button>
                </div>

                <p className="muted">
                    Tổng số văn bản: {totalElements}
                </p>

                {error && <p className="error">{error}</p>}

                {loading ? (
                    <p className="muted">Đang tải văn bản...</p>
                ) : documents.length > 0 ? (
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
                                    <td>{page * soLuong + index + 1}</td>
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
                    <p className="muted">Chưa có văn bản nào.</p>
                )}

                <div className="btns pager">
                    <button
                        type="button"
                        disabled={page <= 0 || loading}
                        onClick={() => {
                            const nextPage = page - 1;
                            setPage(nextPage);
                            loadArticles(nextPage);
                        }}
                    >
                        Trang trước
                    </button>

                    <span>
                        Trang {totalPages === 0 ? 0 : page + 1} / {totalPages}
                    </span>

                    <button
                        type="button"
                        disabled={page + 1 >= totalPages || loading}
                        onClick={() => {
                            const nextPage = page + 1;
                            setPage(nextPage);
                            loadArticles(nextPage);
                        }}
                    >
                        Trang sau
                    </button>
                </div>
            </section>
        </div>
    );
}

// ==========================================
// 5. HIỂN THỊ KẾT QUẢ TÌM KIẾM PHÁP LUẬT
// ==========================================


function FindResults({ data }) {
    if (!Array.isArray(data)) {
        return <Result data={data} />;
    }

    if (data.length === 0) {
        return (
            <p className="muted">
                Không tìm thấy kết quả phù hợp.
            </p>
        );
    }

    return (
        <div className="find-results">
            {data.map((item, index) => {
                const document = item.vanBan;
                const target = item.thanhPhan;
                const parents = item.thanhPhanCha ?? [];
                const children = item.thanhPhanCon ?? [];

                return (
                    <article
                        className="card law-result"
                        key={target?.id ?? index}
                    >
                        <div className="result-header">
                            <span className="result-number">
                                KẾT QUẢ {index + 1}
                            </span>
                            <span className="result-status">
                                Tìm thấy
                            </span>
                        </div>

                        {/* THÀNH PHẦN TÌM THẤY */}
                        <section className="target-content">
                            <h2>Thành phần tìm thấy</h2>

                            <h3>
                                {target?.loai_thanh_phan ?? 'Nội dung pháp luật'}
                                {target?.stt != null
                                    ? ` ${target.stt}`
                                    : ''}
                            </h3>

                            <p className="target-text">
                                {target?.noi_dung ?? 'Không có nội dung'}
                            </p>
                        </section>

                        {/* TRÍCH DẪN PHÁP LÝ */}
                        <section className="citation-content">
                            <h3>📖 Trích dẫn pháp lý</h3>

                            <p>
                                <strong>Văn bản: </strong>
                                {document?.ten ?? 'Chưa có tên văn bản'}
                            </p>

                            <p>
                                <strong>Mã văn bản: </strong>
                                {document?.id ?? 'Không có'}
                            </p>

                            {parents.length > 0 ? (
                                <div className="citation-path">
                                    {parents.map((parent, i) => (
                                        <div
                                            className="citation-item"
                                            key={parent.id ?? i}
                                        >
                                            <span className="citation-type">
                                                {parent.loai_thanh_phan}
                                                {parent.stt != null
                                                    ? ` ${parent.stt}`
                                                    : ''}
                                            </span>

                                            {parent.noi_dung && (
                                                <p>{parent.noi_dung}</p>
                                            )}
                                        </div>
                                    ))}

                                    <div className="citation-item current">
                                        <span className="citation-type">
                                            {target?.loai_thanh_phan}
                                            {target?.stt != null
                                                ? ` ${target.stt}`
                                                : ''}
                                        </span>
                                        <span className="citation-note">
                                            ← Vị trí chứa nội dung tìm thấy
                                        </span>
                                    </div>
                                </div>
                            ) : (
                                <p className="muted">
                                    Chưa có thông tin trích dẫn cấp cha.
                                </p>
                            )}

                            {document?.url && (
                                <a
                                    href={document.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="document-link"
                                >
                                    Xem văn bản gốc →
                                </a>
                            )}
                        </section>

                        {/* THÀNH PHẦN CON */}
                        {children.length > 0 && (
                            <details className="related-content">
                                <summary>
                                    Nội dung chi tiết ({children.length})
                                </summary>

                                <div className="children-list">
                                    {children.map((child, i) => (
                                        <div
                                            className="child-item"
                                            key={child.id ?? i}
                                        >
                                            <strong>
                                                {child.loai_thanh_phan}
                                                {child.stt != null
                                                    ? ` ${child.stt}`
                                                    : ''}
                                            </strong>

                                            <p>
                                                {child.noi_dung ??
                                                    'Không có nội dung'}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </details>
                        )}
                    </article>
                );
            })}
        </div>
    );
}


// ==========================================
// 6. TÌM KIẾM PHÁP LUẬT
// ==========================================

function FindTab() {
    const [keyword, setKeyword] = useState('');
    const [limit, setLimit] = useState(5);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    async function search(event) {
        event.preventDefault();

        if (!keyword.trim()) {
            setError('Vui lòng nhập từ khóa cần tìm.');
            return;
        }

        try {
            setLoading(true);
            setError('');
            setData(null);

            const result = await callApi(
                `/api/Find?q=${encodeURIComponent(keyword)}&k=${limit}`
            );

            setData(result);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className="card">
            <h2>Tìm kiếm pháp luật</h2>

            <form onSubmit={search}>
                <label>
                    Nhập từ khóa
                    <input
                        value={keyword}
                        onChange={(e) => setKeyword(e.target.value)}
                        placeholder="Ví dụ: hợp đồng, quyền sử dụng đất..."
                    />
                </label>

                <label>
                    Số lượng kết quả
                    <select
                        value={limit}
                        onChange={(e) => setLimit(Number(e.target.value))}
                    >
                        <option value={5}>5 kết quả</option>
                        <option value={10}>10 kết quả</option>
                        <option value={20}>20 kết quả</option>
                    </select>
                </label>

                <button type="submit" disabled={loading}>
                    {loading ? 'Đang tìm kiếm...' : 'Tìm kiếm'}
                </button>
            </form>

            {error && <p className="error">{error}</p>}

            {data !== null && (
                <div style={{ marginTop: 20 }}>
                    <h2>Kết quả tìm kiếm</h2>
                    <FindResults data={data} />
                </div>
            )}
        </section>
    );
}

// ==========================================
// 7. NHẬN DIỆN THỰC THỂ NER
// ==========================================

function NerTab() {
    const [text, setText] = useState('');
    const [id, setId] = useState('');
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    async function extractNER() {
        if (!text.trim()) {
            setError('Vui lòng nhập nội dung cần nhận diện.');
            return;
        }

        try {
            setLoading(true);
            setError('');
            setData(null);

            const result = await callApi('/api/ner/extract', {
                method: 'POST',
                body: text,
                textBody: true
            });

            setData(result);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    async function getNER() {
        if (!id.trim()) {
            setError('Vui lòng nhập ID cần tra cứu.');
            return;
        }

        try {
            setLoading(true);
            setError('');
            setData(null);

            const result = await callApi(
                `/api/ner/getNER?id=${encodeURIComponent(id)}`
            );

            setData(result);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className="card">
            <h2>Nhận diện thực thể NER</h2>

            <label>
                Nội dung cần nhận diện
                <textarea
                    rows="7"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Nhập nội dung văn bản pháp luật..."
                />
            </label>

            <button onClick={extractNER} disabled={loading}>
                {loading ? 'Đang xử lý...' : 'Thực hiện nhận diện NER'}
            </button>

            <hr />

            <h2>Tra cứu NER theo ID</h2>

            <div className="row">
                <input
                    value={id}
                    onChange={(e) => setId(e.target.value)}
                    placeholder="Nhập ID"
                />

                <button onClick={getNER} disabled={loading}>
                    Tra cứu
                </button>
            </div>

            {error && <p className="error">{error}</p>}

            <Result
                data={data}
                loading={loading}
                error=""
            />
        </section>
    );
}

// ==========================================
// 8. KIỂM TRA NEO4J
// ==========================================

function Neo4jTab() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    async function checkNeo4j() {
        try {
            setLoading(true);
            setError('');

            const result = await callApi('/api/neo4j/check');

            setData(result);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        checkNeo4j();
    }, []);

    return (
        <section className="card">
            <h2>Kiểm tra kết nối Neo4j</h2>

            <p className="muted">
                Kiểm tra trạng thái kết nối giữa hệ thống và cơ sở dữ liệu Neo4j.
            </p>

            <button onClick={checkNeo4j} disabled={loading}>
                {loading ? 'Đang kiểm tra...' : 'Kiểm tra lại'}
            </button>

            <div style={{ marginTop: 20 }}>
                <Result
                    data={data}
                    loading={loading}
                    error={error}
                />
            </div>
        </section>
    );
}

// ==========================================
// 9. TRANG CHỦ
// ==========================================

function HomeTab({ onNavigate }) {
    const [keyword, setKeyword] = useState('');
    const [results, setResults] = useState(null);
    const [searchLoading, setSearchLoading] = useState(false);
    const [searchError, setSearchError] = useState('');

    const [documents, setDocuments] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    async function loadLatest() {
        try {
            setLoading(true);
            setError('');

            const data = await callApi(
                '/api/Article?trang=0&soLuong=5'
            );

            setDocuments(data?.content ?? []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadLatest();
    }, []);

    async function search(event) {
        event.preventDefault();

        if (!keyword.trim()) {
            setSearchError('Vui lòng nhập từ khóa cần tìm.');
            return;
        }

        try {
            setSearchLoading(true);
            setSearchError('');
            setResults(null);

            const data = await callApi(
                `/api/Find?q=${encodeURIComponent(keyword)}&k=5`
            );

            setResults(data);
        } catch (err) {
            setSearchError(err.message);
        } finally {
            setSearchLoading(false);
        }
    }

    return (
        <>
            <section className="hero">
                <div className="hero-content">
                    <span className="hero-label">
                        HỆ THỐNG TRA CỨU DỮ LIỆU PHÁP LUẬT
                    </span>

                    <h2>CONTEXTUALLAW</h2>

                    <p>
                        Tra cứu, tìm kiếm và khai thác thông tin văn bản pháp luật.
                    </p>

                    <form className="home-search" onSubmit={search}>
                        <input
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                            placeholder="Nhập từ khóa pháp luật bạn muốn tìm..."
                        />

                        <button type="submit" disabled={searchLoading}>
                            {searchLoading ? 'Đang tìm...' : 'Tìm kiếm'}
                        </button>
                    </form>

                    <p className="search-note">
                        Nhập từ khóa để bắt đầu tra cứu.
                    </p>
                </div>
            </section>

            <div className="home-layout">
                <section className="card">
                    <h2>Kết quả tìm kiếm</h2>

                    {searchError && (
                        <p className="error">{searchError}</p>
                    )}

                    {searchLoading && (
                        <p className="muted">Đang tìm kiếm...</p>
                    )}

                    {!searchLoading && !searchError && results === null && (
                        <p className="muted">
                            Nhập từ khóa phía trên để bắt đầu tra cứu.
                        </p>
                    )}

                    {results !== null && (
                        <FindResults data={results} />
                    )}
                </section>

                <aside className="card quick-card">
                    <h2>Truy cập nhanh</h2>

                    <button onClick={() => onNavigate('article')}>
                        Quản lý văn bản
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
                        type="button"
                        onClick={loadLatest}
                        disabled={loading}
                    >
                        {loading ? 'Đang tải...' : 'Làm mới'}
                    </button>
                </div>

                {error && <p className="error">{error}</p>}

                {loading && documents.length === 0 ? (
                    <p className="muted">Đang tải văn bản từ hệ thống...</p>
                ) : documents.length > 0 ? (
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
                                    <td>{item.soHieu ?? ''}</td>
                                    <td>{item.tenVanBan ?? ''}</td>
                                    <td>{item.loaiVanBan ?? ''}</td>
                                    <td>{item.coQuanBanHanh ?? ''}</td>
                                </tr>
                            ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    !error && (
                        <p className="muted">
                            Hiện chưa có văn bản để hiển thị.
                        </p>
                    )
                )}
            </section>
        </>
    );
}

// ==========================================
// 10. DANH SÁCH MENU
// ==========================================

const TABS = [
    { key: 'home', label: 'TRANG CHỦ' },
    { key: 'article', label: 'VĂN BẢN' },
    { key: 'find', label: 'TÌM KIẾM' },
    { key: 'ner', label: 'NER' },
    { key: 'neo4j', label: 'NEO4J' }
];

// ==========================================
// 11. COMPONENT APP CHÍNH
// ==========================================

function App() {
    const [tab, setTab] = useState('home');

    function renderContent() {
        switch (tab) {
            case 'home':
                return <HomeTab onNavigate={setTab} />;

            case 'article':
                return <ArticleTab />;

            case 'find':
                return <FindTab />;

            case 'ner':
                return <NerTab />;

            case 'neo4j':
                return <Neo4jTab />;

            default:
                return <HomeTab onNavigate={setTab} />;
        }
    }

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
