/* Distribución mantenida de Kage-Baileys por xrljosedv. Los avisos y licencias originales se conservan en LICENSE y NOTICE.md. */
/*
 * Kage-Baileys Modded — RichSend & RichHelper
 * Envío de tarjetas HTML y helper sock.createAIRich / sock.sendAIRich / sendMessage({ rich })
 * con bypassDownload = true activado por defecto.
 */

import { AIRich } from '../MessageBuilder/index.js';
import { newRichId, stringifyEscaped } from './rich-fix.js';

const CAPS = [34, 58, 29, 1, 67, 60, 55, 8];
const hex = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
const respId = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;

export async function sendHtmlAIRich(sock, jid, html, opts = {}) {
    const label = String(opts.label || '').slice(0, 120);
    const rich = new AIRich(sock, { dynamic: true, unsupportedTypeAlert: false });
    rich.setContextInfo({
        forwardingScore: 1,
        isForwarded: true,
        forwardedAiBotMessageInfo: { botJid: opts.botJid || globalThis.uiBotJid || '867051314767696@bot' },
        forwardOrigin: 4
    });
    rich._nodes.push({
        id: null,
        section: AIRich.newLayout('Single', {
            __typename: 'GenAIaeacdsnwHtmlPrimitive',
            payload: html,
            trusted_sources: opts.trusted || []
        }),
        submessage: label ? { messageType: 2, messageText: label } : null
    });
    const sendOpts = { bypassDownload: opts.bypassDownload !== false, forwarded: true };
    if (opts.quoted) sendOpts.quoted = opts.quoted;
    const sent = await rich.send(jid, sendOpts);
    return { key: sent.key, message: sent.message || {} };
}

export function buildRichHtmlPayload(html, label, botJid, quoted, trusted) {
    const q = quoted?.key && quoted?.message
        ? {
              stanzaId: quoted.key.id,
              participant: quoted.key.participant || quoted.sender,
              remoteJid: quoted.chat || quoted.key.remoteJid,
              quotedMessage: quoted.message
          }
        : {};
    return {
        messageContextInfo: {
            deviceListMetadata: {},
            deviceListMetadataVersion: 2,
            botMetadata: { capabilityMetadata: { capabilities: CAPS } }
        },
        botForwardedMessage: {
            message: {
                richResponseMessage: {
                    messageType: 1,
                    submessages: [{ messageType: 2, messageText: label }],
                    unifiedResponse: {
                        data: Buffer.from(
                            stringifyEscaped({
                                response_id: respId(),
                                sections: [
                                    {
                                        view_model: {
                                            primitive: {
                                                __typename: 'GenAIaeacdsnwHtmlPrimitive',
                                                payload: html,
                                                trusted_sources: trusted || []
                                            },
                                            __typename: 'GenAISingleLayoutViewModel'
                                        }
                                    }
                                ]
                            })
                        ).toString('base64')
                    },
                    contextInfo: {
                        forwardingScore: 1,
                        isForwarded: true,
                        forwardedAiBotMessageInfo: { botJid },
                        forwardOrigin: 4,
                        ...q
                    }
                }
            }
        }
    };
}

export async function sendHtml(sock, jid, html, opts = {}) {
    const label = String(opts.label || '').slice(0, 120);
    const botJid = opts.botJid || globalThis.uiBotJid || '867051314767696@bot';
    try {
        const id = newRichId(sock);
        await sock.relayMessage(jid, buildRichHtmlPayload(html, label, botJid, opts.quoted, opts.trusted), {
            messageId: id
        });
        return { key: { remoteJid: jid, fromMe: true, id }, message: {} };
    } catch {
        return sendHtmlAIRich(sock, jid, html, opts);
    }
}

export function makeRichHelper(sock) {
    if (!sock) throw new Error('Se requiere el socket de WhatsApp');
    sock.createAIRich = (options = {}) => new AIRich(sock, options);

    sock.sendAIRich = async (jid, builder = {}, options = {}) => {
        const instance = builder instanceof AIRich ? builder : Object.assign(new AIRich(sock), builder);
        return instance.send(jid, { bypassDownload: true, ...options });
    };

    sock.sendHtml = (jid, html, opts = {}) => sendHtml(sock, jid, html, opts);
    sock.sendHtmlAIRich = (jid, html, opts = {}) => sendHtmlAIRich(sock, jid, html, opts);

    if (!sock.__richSendMessageWrapped && typeof sock.sendMessage === 'function') {
        const originalSendMessage = sock.sendMessage.bind(sock);
        sock.sendMessage = async (jid, content = {}, options = {}) => {
            if (!content || typeof content !== 'object' || !content.rich || typeof content.rich !== 'object') {
                return originalSendMessage(jid, content, options);
            }

            const data = content.rich;
            const builder = new AIRich(sock);
            const addMany = (value, fn) => {
                if (value == null) return;
                for (const item of Array.isArray(value) ? value : [value]) fn(item);
            };

            if (data.title) builder.addMetadata(String(data.title));
            if (data.text != null) addMany(data.text, (value) => builder.addText(String(value)));
            if (data.hyperlink != null) addMany(data.hyperlink, (value) => builder.addText(String(value)));
            if (data.code != null) {
                const codes = Array.isArray(data.code) && typeof data.code[0] === 'string' ? [data.code] : data.code;
                addMany(codes, (value) => {
                    if (Array.isArray(value)) builder.addCode(String(value[0] || 'text'), String(value[1] || ''));
                    else if (value && typeof value === 'object') {
                        builder.addCode(String(value.language || 'text'), String(value.code || value.text || ''));
                    }
                });
            }
            if (data.table != null) addMany(data.table, (value) => builder.addTable(value));
            if (data.image != null) {
                addMany(data.image, (value) =>
                    builder.addImage(typeof value === 'string' ? value : value.url || value.image, typeof value === 'object' ? value : {})
                );
            }
            if (data.video != null) {
                addMany(data.video, (value) =>
                    builder.addVideo(typeof value === 'string' ? value : value.url || value.video, typeof value === 'object' ? value : {})
                );
            }
            if (data.source != null) builder.addSource(data.source);
            if (data.product != null) addMany(data.product, (value) => builder.addProduct(value));
            if (data.post != null) addMany(data.post, (value) => builder.addPost(value));
            if (data.widget != null) addMany(data.widget, (value) => builder.addWidget(value));
            if (data.tip != null || data.addtip != null) addMany(data.addtip ?? data.tip, (value) => builder.addTip(String(value)));
            if (data.suggest != null) builder.addSuggest(data.suggest);
            if (data.footer != null) builder.addMetadata(String(data.footer));
            if (data.footerAction != null) addMany(data.footerAction, (value) => builder.addFooterAction(value));
            if (data.reels != null) addMany(data.reels, (value) => builder.addReels(value));
            if (data.foaText != null) addMany(data.foaText, (value) => builder.addFOAText(String(value)));

            return builder.send(jid, { bypassDownload: true, ...options });
        };
        sock.__richSendMessageWrapped = true;
    }

    return sock;
}
