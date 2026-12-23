import { useState } from 'react';
import { send } from './useFeedback';

function Thumb({ down }) {
    return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path transform={down ? 'rotate(180 12 12)' : undefined}
            d="M7 10H3v11h4V10Zm0 0c3-2 5-5 5-8 3 0 4 2 3 5l-.5 2H20a2 2 0 0 1 2 2.5l-2 8a2 2 0 0 1-2 1.5H7" />
    </svg>;
}

export function Feedback({ feedback: { query, votes }, type, targetId, position }) {
    const [saved, setSaved] = useState(null);
    const [state, setState] = useState('idle');
    const selected = saved ?? votes?.find(v => v.type === type && v.targetId === targetId)?.relevant;
    async function vote(relevant) {
        if (state === 'saving' || relevant === selected) return;
        setState('saving');
        try {
            await send('', 'PUT', { query, type, targetId, position, relevant });
            setSaved(relevant);
            setState('saved');
        } catch {
            setState('error');
        }
    }
    return <div className="feedback" role="group" aria-label={`Đánh giá kết quả thứ ${position}`}>
        <span>Kết quả này có phù hợp không?</span>
        <div className="feedback-actions">
            {[true, false].map(value => <button key={String(value)} type="button"
                aria-pressed={selected === value} disabled={!votes || state === 'saving'}
                onClick={() => vote(value)}>
                <Thumb down={!value} />
                {value ? 'Phù hợp' : 'Không phù hợp'}
            </button>)}
        </div>
        <span role="status">
            {state === 'saving' && 'Đang lưu…'}
            {state === 'saved' && 'Đã ghi nhận'}
            {state === 'error' && 'Chưa lưu được. Hãy chọn lại để thử.'}
        </span>
    </div>;
}
