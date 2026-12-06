/**
 * Reconciliación granular de hijos con clave estable (`data-dom-key`) para preservar
 * nodos DOM existentes e imágenes ya decodificadas durante actualizaciones parciales.
 */

function parseSingleElementFromHtml(html, doc) {
    const tpl = doc.createElement('template');
    tpl.innerHTML = String(html || '').trim();
    const el = tpl.content.firstElementChild;
    return el || null;
}

export function reconcileKeyedChildren(container, entries = []) {
    const stats = { reused: 0, updated: 0, inserted: 0, removed: 0 };
    if (!container || typeof container.ownerDocument === 'undefined') return stats;
    const doc = container.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc) return stats;

    const list = Array.isArray(entries) ? entries.filter(e => e && e.key) : [];
    if (!list.length) {
        if (container.children && container.children.length > 0) {
            stats.removed = container.children.length;
            container.innerHTML = '';
        }
        return stats;
    }

    const existingByKey = new Map();
    const unkeyedChildren = [];
    const currentChildren = Array.from(container.children || []);
    for (const child of currentChildren) {
        const k = child.getAttribute?.('data-dom-key');
        if (k) {
            existingByKey.set(k, child);
        } else {
            unkeyedChildren.push(child);
        }
    }

    // Camino rápido: primer pintado (sin hijos con clave todavía)
    if (existingByKey.size === 0) {
        const frag = doc.createDocumentFragment();
        for (const entry of list) {
            const el = parseSingleElementFromHtml(entry.html, doc);
            if (!el) continue;
            el.setAttribute('data-dom-key', entry.key);
            el.setAttribute('data-dom-sig', String(entry.sig ?? entry.html ?? ''));
            frag.appendChild(el);
            stats.inserted += 1;
        }
        container.replaceChildren(frag);
        return stats;
    }

    const wantedKeys = new Set(list.map(e => e.key));
    for (const stale of unkeyedChildren) {
        stale.remove();
        stats.removed += 1;
    }
    for (const [key, node] of existingByKey.entries()) {
        if (!wantedKeys.has(key)) {
            node.remove();
            existingByKey.delete(key);
            stats.removed += 1;
        }
    }

    let cursorIndex = 0;
    for (const entry of list) {
        const sig = String(entry.sig ?? entry.html ?? '');
        let node = existingByKey.get(entry.key);

        if (node) {
            const prevSig = node.getAttribute('data-dom-sig');
            if (prevSig === sig) {
                stats.reused += 1;
            } else {
                const nextEl = parseSingleElementFromHtml(entry.html, doc);
                if (nextEl) {
                    nextEl.setAttribute('data-dom-key', entry.key);
                    nextEl.setAttribute('data-dom-sig', sig);
                    container.replaceChild(nextEl, node);
                    node = nextEl;
                    existingByKey.set(entry.key, node);
                    stats.updated += 1;
                }
            }
        } else {
            const nextEl = parseSingleElementFromHtml(entry.html, doc);
            if (!nextEl) continue;
            nextEl.setAttribute('data-dom-key', entry.key);
            nextEl.setAttribute('data-dom-sig', sig);
            node = nextEl;
            existingByKey.set(entry.key, node);
            stats.inserted += 1;
        }

        if (node) {
            const ref = container.children[cursorIndex] || null;
            if (node !== ref) {
                container.insertBefore(node, ref);
            }
            cursorIndex += 1;
        }
    }

    return stats;
}
