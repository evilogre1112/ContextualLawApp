import { labels } from './entityLabels';

export function markedText(text, marks) {
    if (!marks) return text;
    const parts = [];
    let cursor = 0;
    for (const { start, end, types } of marks) {
        const value = text.slice(start, end);
        const label = [...types].map(type => labels[type] || type).join(' · ');
        parts.push(text.slice(cursor, start), <span key={start} className="entity-term"
            tabIndex={0} role="term" aria-label={value + ', ' + label}
            data-type={[...types][0]} data-label={label}>{value}</span>);
        cursor = end;
    }
    return [...parts, text.slice(cursor)];
}
