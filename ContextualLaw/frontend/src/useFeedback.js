import { useEffect, useState } from 'react';

const endpoint = 'http://localhost:8080/api/search-feedback';
const storageKey = 'contextualLaw.feedbackId';
let temporaryId;

function browserId() {
    try {
        const saved = localStorage.getItem(storageKey);
        if (saved) return saved;
        temporaryId ??= crypto.randomUUID();
        localStorage.setItem(storageKey, temporaryId);
    } catch {
        temporaryId ??= crypto.randomUUID();
    }
    return temporaryId;
}

export async function send(path, method, body, signal) {
    const response = await fetch(endpoint + path, {
        method, signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ browserId: browserId(), ...body }),
    });
    if (!response.ok) throw new Error();
    return response;
}

export function useFeedback(query) {
    const [votes, setVotes] = useState(null);
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        send('/lookup', 'POST', { query }, signal)
            .then(response => response.json())
            .then(data => { if (!signal.aborted) setVotes(data); })
            .catch(() => { if (!signal.aborted) setVotes([]); });
        return () => controller.abort();
    }, [query]);
    return { query, votes };
}
