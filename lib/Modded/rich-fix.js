/* Distribución mantenida de Kage-Baileys por xrljosedv. Los avisos y licencias originales se conservan en LICENSE y NOTICE.md. */
/*
 * Kage-Baileys Modded — RichFix (bypassDownload = true automático)
 * Permite que los mensajes richResponseMessage (tarjetas HTML / AIRich / ORich / JarvisRich)
 * se muestren inmediatamente sin botón "Descargar", conservando messageContextInfo y unifiedResponseMutation.
 */

import crypto from 'node:crypto';
import { generateMessageIDV2 } from '../Utils/generics.js';

export function newRichId(sock) {
    try {
        return generateMessageIDV2(sock?.user?.id);
    } catch {
        return '3EB0' + crypto.randomBytes(14).toString('hex').toUpperCase();
    }
}

export const stringifyEscaped = (obj) =>
    JSON.stringify(obj).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

export function verificationMetadata() {
    const blob = (tag, size) =>
        Buffer.concat([Buffer.from(tag), crypto.randomBytes(Math.max(0, size - tag.length))]).toString('base64');
    return {
        proofs: [
            {
                version: 1,
                useCase: 1,
                signature: blob('Kage-Baileys.RichSignature', 64),
                certificateChain: [
                    blob('Kage-Baileys.RichCertificate', 684),
                    blob('Kage-Baileys.RichCertificate', 892)
                ]
            }
        ]
    };
}

export function richOf(message) {
    const r =
        message?.botForwardedMessage?.message?.richResponseMessage ??
        message?.botForwardedMessage?.richResponseMessage ??
        message?.richResponseMessage;
    if (!r || !r.unifiedResponse) return null;
    const d = r.unifiedResponse.data;
    return d && d.length ? r : null;
}

export function editTargetOf(message) {
    const p =
        message?.botForwardedMessage?.message?.protocolMessage ??
        message?.protocolMessage;
    return p?.key?.id || null;
}

export function buildRichEdit(jid, id, message) {
    const protocolMessage = {
        key: { remoteJid: jid, fromMe: true, id },
        type: 14,
        editedMessage: message
    };
    const hasForward = Boolean(message?.botForwardedMessage);
    const out = hasForward
        ? { botForwardedMessage: { message: { protocolMessage } } }
        : { protocolMessage };
    if (message?.messageContextInfo) {
        out.messageContextInfo = message.messageContextInfo;
    }
    return out;
}

const isRichAutoRenderEnabled = () => globalThis.richAutoRender !== false;

export function installRichFix(sock) {
    if (!sock || sock.__kageRichFix || typeof sock.relayMessage !== 'function') return sock;
    sock.__kageRichFix = true;

    const orig = sock.relayMessage.bind(sock);
    const pending = new Map();

    sock.relayMessage = async function relayMessage(jid, message, opts = {}) {
        const target = editTargetOf(message);
        if (target && pending.has(target)) {
            clearTimeout(pending.get(target));
            pending.delete(target);
        }

        const res = await orig(jid, message, opts);

        try {
            if (isRichAutoRenderEnabled() && !opts.__noBypass && richOf(message)) {
                const id = opts?.messageId || (typeof res === 'string' ? res : null);
                if (id && !pending.has(id)) {
                    const timer = setTimeout(() => {
                        pending.delete(id);
                        orig(jid, buildRichEdit(jid, id, message), {
                            messageId: newRichId(sock),
                            __noBypass: true
                        }).catch((err) => {
                            sock.logger?.warn?.({ error: err?.message }, '[Kage-Baileys] Error en edición automática bypassDownload');
                        });
                    }, 250);
                    if (timer.unref) timer.unref();
                    pending.set(id, timer);
                    if (pending.size > 200) pending.delete(pending.keys().next().value);
                }
            }
        } catch (err) {
            sock.logger?.warn?.({ error: err?.message }, '[Kage-Baileys] Error en richFix');
        }

        return res;
    };

    return sock;
}
