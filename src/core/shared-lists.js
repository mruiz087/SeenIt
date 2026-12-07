export const SHARED_LIST_FORMAT = 'seenit-list-v1';
export const SHARED_LIST_HASH_PREFIX = '#share-list=';
export const MAX_SHARED_LIST_ITEMS = 200;
export const MAX_SHARED_LIST_NAME_LENGTH = 80;

export function toBase64Url(bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    let bin = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < arr.length; i += chunkSize) {
        bin += String.fromCharCode(...arr.subarray(i, i + chunkSize));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(str) {
    const clean = String(str || '').trim().replace(/-/g, '+').replace(/_/g, '/');
    if (!clean) return new Uint8Array(0);
    const padLen = (4 - (clean.length % 4)) % 4;
    const padded = clean + '='.repeat(padLen);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i);
    }
    return out;
}

function sanitizeListName(rawName, fallback = 'Lista compartida') {
    const cleaned = String(rawName ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_SHARED_LIST_NAME_LENGTH);
    return cleaned || fallback;
}

function sanitizeListTipo(rawTipo) {
    const t = String(rawTipo || '').trim().toLowerCase();
    if (t === 'movie' || t === 'movies') return 'movie';
    if (t === 'tv' || t === 'series' || t === 'show') return 'tv';
    return null;
}

export function buildCompactSharedListPayload(list, itemLookup = null) {
    const tipo = sanitizeListTipo(list?.tipo ?? list?.t) || 'tv';
    const name = sanitizeListName(list?.name ?? list?.n);
    const rawIds = Array.isArray(list?.itemIds)
        ? list.itemIds
        : (Array.isArray(list?.items) ? list.items : []);
    const seen = new Set();
    const items = [];

    for (const rawEntry of rawIds) {
        const id = Array.isArray(rawEntry)
            ? Number(rawEntry[0])
            : (typeof rawEntry === 'object' && rawEntry !== null
                ? Number(rawEntry.id_tmdb ?? rawEntry.id)
                : Number(rawEntry));
        if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
        seen.add(id);
        const found = typeof itemLookup === 'function' ? itemLookup(tipo, id) : null;
        const explicitTitle = Array.isArray(rawEntry)
            ? rawEntry[1]
            : (typeof rawEntry === 'object' && rawEntry !== null ? (rawEntry.titulo || rawEntry.title || rawEntry.name) : '');
        const title = String(found?.titulo || explicitTitle || '').replace(/\s+/g, ' ').trim().slice(0, 70);
        items.push(title ? [id, title] : id);
        if (items.length >= MAX_SHARED_LIST_ITEMS) break;
    }

    const coverId = Number(list?.coverId ?? list?.c);
    const payload = {
        v: 1,
        n: name,
        t: tipo,
        items,
    };
    if (Number.isFinite(coverId) && coverId > 0 && seen.has(coverId)) {
        payload.c = coverId;
    }
    return payload;
}

export function encodeSharedListTokenSync(list, itemLookup = null) {
    const payload = buildCompactSharedListPayload(list, itemLookup);
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    return `u.${toBase64Url(bytes)}`;
}

async function runByteStreamTransform(stream, inputBytes) {
    const writer = stream.writable.getWriter();
    await writer.write(inputBytes);
    await writer.close();
    const chunks = [];
    const reader = stream.readable.getReader();
    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) chunks.push(value);
    }
    const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
    }
    return merged;
}

export async function encodeSharedListToken(list, itemLookup = null) {
    const payload = buildCompactSharedListPayload(list, itemLookup);
    const json = JSON.stringify(payload);
    const rawBytes = new TextEncoder().encode(json);
    const uncompressedToken = `u.${toBase64Url(rawBytes)}`;

    if (typeof CompressionStream === 'function') {
        try {
            const compressed = await runByteStreamTransform(new CompressionStream('deflate-raw'), rawBytes);
            const compressedToken = `z.${toBase64Url(compressed)}`;
            if (compressedToken.length < uncompressedToken.length) {
                return compressedToken;
            }
        } catch (_) {
            // Fallback to uncompressed token
        }
    }
    return uncompressedToken;
}

export async function decodeSharedListToken(rawToken) {
    const clean = String(rawToken || '').trim();
    if (!clean) throw new Error('El enlace de lista está vacío.');

    let bytes;
    if (clean.startsWith('z.')) {
        if (typeof DecompressionStream !== 'function') {
            throw new Error('Tu navegador no puede descomprimir este enlace.');
        }
        const compressedBytes = fromBase64Url(clean.slice(2));
        bytes = await runByteStreamTransform(new DecompressionStream('deflate-raw'), compressedBytes);
    } else if (clean.startsWith('u.')) {
        bytes = fromBase64Url(clean.slice(2));
    } else {
        bytes = fromBase64Url(clean);
    }

    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text);
}

export function buildSharedListUrl(token, locationLike = null) {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) return '';
    const loc = locationLike || (typeof window !== 'undefined' ? window.location : null);
    if (!loc) return `${SHARED_LIST_HASH_PREFIX}${cleanToken}`;
    const origin = loc.origin && loc.origin !== 'null' ? loc.origin : '';
    const pathname = loc.pathname || '/';
    return `${origin}${pathname}${SHARED_LIST_HASH_PREFIX}${cleanToken}`;
}

export function extractSharedListTokenFromInput(rawInput) {
    const text = String(rawInput || '').trim();
    if (!text) return '';

    const hashIdx = text.toLowerCase().indexOf('#share-list=');
    if (hashIdx >= 0) {
        const after = text.slice(hashIdx + '#share-list='.length).trim();
        return decodeURIComponent(after.split(/[&#\s]/)[0] || '');
    }

    if (/^(z|u)\.[A-Za-z0-9_-]+$/.test(text)) {
        return text;
    }

    return '';
}

function normalizeParsedItemsList(rawItems, defaultTipo) {
    const arr = Array.isArray(rawItems) ? rawItems : [];
    const seen = new Set();
    const out = [];

    for (const entry of arr) {
        let id = 0;
        let tipo = defaultTipo;
        let titulo = '';
        let portada = null;
        let fecha_estreno = null;
        let vote_average = null;

        if (typeof entry === 'number' || typeof entry === 'string') {
            id = Number(entry);
        } else if (Array.isArray(entry)) {
            id = Number(entry[0]);
            titulo = String(entry[1] || '').trim();
        } else if (entry && typeof entry === 'object') {
            id = Number(entry.id_tmdb ?? entry.id);
            tipo = sanitizeListTipo(entry.tipo || entry.media_type) || defaultTipo;
            titulo = String(entry.titulo || entry.title || entry.name || '').trim();
            portada = typeof entry.portada === 'string' && entry.portada.trim() ? entry.portada.trim() : null;
            fecha_estreno = typeof entry.fecha_estreno === 'string' && entry.fecha_estreno.trim() ? entry.fecha_estreno.trim() : null;
            const score = Number(entry.vote_average);
            vote_average = Number.isFinite(score) && score > 0 ? score : null;
        }

        if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
        seen.add(id);
        out.push({
            id_tmdb: Math.round(id),
            tipo: tipo === 'movie' ? 'movie' : 'tv',
            titulo: titulo.slice(0, 120),
            portada,
            fecha_estreno,
            vote_average,
        });
        if (out.length >= MAX_SHARED_LIST_ITEMS) break;
    }

    return out;
}

export async function parseImportedListData(rawInput) {
    if (rawInput == null) {
        throw new Error('No se encontraron datos de lista para importar.');
    }

    let parsedObj = null;
    if (typeof rawInput === 'string') {
        const trimmed = rawInput.trim();
        if (!trimmed) {
            throw new Error('Pega un enlace compartido o selecciona un archivo JSON.');
        }
        const token = extractSharedListTokenFromInput(trimmed);
        if (token) {
            try {
                parsedObj = await decodeSharedListToken(token);
            } catch (_) {
                throw new Error('El enlace compartido está dañado o incompleto.');
            }
        } else {
            try {
                parsedObj = JSON.parse(trimmed);
            } catch (_) {
                throw new Error('Formato inválido. Usa un enlace compartido de SeenIt o un JSON exportado.');
            }
        }
    } else if (typeof rawInput === 'object') {
        parsedObj = rawInput;
    }

    if (!parsedObj || typeof parsedObj !== 'object') {
        throw new Error('El archivo o enlace no contiene una lista válida.');
    }

    const listBlock = (parsedObj.list && typeof parsedObj.list === 'object')
        ? parsedObj.list
        : parsedObj;

    const rawTipo = listBlock.tipo ?? listBlock.t ?? parsedObj.tipo ?? parsedObj.t;
    const tipo = sanitizeListTipo(rawTipo);
    if (!tipo) {
        throw new Error('La lista debe indicar si es de series o películas.');
    }

    const name = sanitizeListName(listBlock.name ?? listBlock.n, 'Lista importada');
    const rawItems = Array.isArray(listBlock.items)
        ? listBlock.items
        : (Array.isArray(listBlock.itemIds) ? listBlock.itemIds : []);
    const items = normalizeParsedItemsList(rawItems, tipo);

    if (!items.length) {
        throw new Error('La lista no contiene títulos válidos para importar.');
    }

    const rawCover = Number(listBlock.coverId ?? listBlock.c);
    const coverId = Number.isFinite(rawCover) && rawCover > 0 && items.some(i => i.id_tmdb === rawCover)
        ? rawCover
        : items[0].id_tmdb;

    return {
        format: SHARED_LIST_FORMAT,
        name,
        tipo,
        coverId,
        items,
    };
}
