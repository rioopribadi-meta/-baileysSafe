/* Distribución mantenida de Kage-Baileys por xrljosedv. Los avisos y licencias originales se conservan en LICENSE y NOTICE.md. */
/*
 * Kage-Baileys Modded — JarvisRich & Lector Universal de Contenido
 * Permite enviar mensajes richResponseMessage con reproductor de audio estilo nota de voz,
 * tarjeta de Podcast (-10 / Play / +10 / 1x) y galería de imágenes lado a lado (jarvis_envelope + unifiedResponseMutation),
 * así como leer/decodificar cualquier mensaje y descargar sus medios cifrados.
 */

import crypto from 'node:crypto';
import { generateMessageIDV2, unixTimestampSeconds } from '../Utils/generics.js';
import { extractMessageContent, normalizeMessageContent, prepareWAMessageMedia } from '../Utils/messages.js';
import { downloadContentFromMessage } from '../Utils/messages-media.js';
import { buildRichEdit, newRichId, verificationMetadata } from './rich-fix.js';

const toBase64 = (val) => {
    if (val == null) return '';
    if (typeof val === 'string') return val;
    return Buffer.from(val).toString('base64');
};

const sha256Hex = (input) => crypto.createHash('sha256').update(String(input)).digest('hex');

const shortResponseId = () => crypto.randomBytes(12).toString('base64url');

const safeJsonParse = (val) => {
    if (typeof val !== 'string') return val && typeof val === 'object' ? val : null;
    try {
        return JSON.parse(val);
    } catch {
        return null;
    }
};

const toStreamBuffer = async (stream) => {
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
};

export class JarvisRich {
    #sock;

    constructor(sock, {
        botJid = '1807055946647697@bot',
        forwardingScore = 2,
        forwardOrigin = 5,
        responseId,
        sessionId,
        parentAgentId
    } = {}) {
        if (!sock) throw new Error('Se requiere el socket de WhatsApp');
        this.#sock = sock;
        this._botJid = botJid;
        this._forwardingScore = forwardingScore;
        this._forwardOrigin = forwardOrigin;
        this._responseId = responseId || shortResponseId();
        this._sessionId = sessionId || crypto.randomUUID();
        this._parentAgentId = parentAgentId || crypto.randomUUID();
        this._introTexts = [];
        this._items = [];
        this._verification = null;
        this._extraContextInfo = {};
    }

    setBotJid(botJid) {
        this._botJid = botJid;
        return this;
    }

    setForwardingScore(score) {
        this._forwardingScore = Number(score) || 2;
        return this;
    }

    setVerification(proofsOrMeta) {
        if (Array.isArray(proofsOrMeta)) {
            this._verification = { proofs: proofsOrMeta };
        } else {
            this._verification = proofsOrMeta;
        }
        return this;
    }

    setContextInfo(ctx) {
        if (ctx && typeof ctx === 'object') {
            this._extraContextInfo = { ...this._extraContextInfo, ...ctx };
        }
        return this;
    }

    setText(text) {
        this._introTexts = [String(text ?? '')];
        return this;
    }

    addText(text) {
        if (text != null && String(text).length) {
            this._introTexts.push(String(text));
        }
        return this;
    }

    text(text) {
        return this.addText(text);
    }

    addAudio(source, { title = 'Audio', fileName = 'one-a.mp3', mimetype = 'audio/mpeg', ptt = false } = {}) {
        this._items.push({ kind: 'audio', source, title, fileName, mimetype, ptt });
        return this;
    }

    addPodcast(source, { title = 'Podcast', fileName = 'podcast-track.mp3', mimetype = 'audio/mpeg', cover, coverTitle = 'Custom Cover', coverFileName = 'menu.jpg', subtitle } = {}) {
        const trackTs = Date.now();
        this._items.push({ kind: 'podcast', source, title, fileName, mimetype, trackTs, subtitle });
        if (cover) {
            this._items.push({ kind: 'podcast_cover', source: cover, title: coverTitle, fileName: coverFileName, mimetype: 'image/jpeg', trackTs });
        }
        return this;
    }

    addImage(source, { title = 'Imagen', fileName, mimetype = 'image/jpeg', caption } = {}) {
        const ts = Date.now();
        this._items.push({ kind: 'image', source, title, fileName: fileName || `image-${ts}.jpg`, mimetype, ts, caption });
        return this;
    }

    addUploadedMedia({
        kind = 'image',
        title = 'Media',
        fileName,
        mimetype,
        directPath,
        mediaKey,
        fileSha256,
        fileEncSha256,
        fileLength = 0,
        mediaKeyTimestamp,
        sandboxPath,
        trackTs
    } = {}) {
        this._items.push({
            kind,
            title,
            fileName: fileName || (kind === 'image' || kind === 'podcast_cover' ? 'image.jpg' : 'audio.mp3'),
            mimetype: mimetype || (kind === 'image' || kind === 'podcast_cover' ? 'image/jpeg' : 'audio/mpeg'),
            preUploaded: {
                directPath,
                mediaKey: toBase64(mediaKey),
                fileSha256: toBase64(fileSha256),
                fileEncSha256: toBase64(fileEncSha256),
                fileLength: Number(fileLength) || 0,
                mediaKeyTimestamp: Number(mediaKeyTimestamp) || unixTimestampSeconds()
            },
            sandboxPath,
            trackTs: trackTs || Date.now()
        });
        return this;
    }

    async _uploadItem(item) {
        if (item.preUploaded) {
            return item.preUploaded;
        }
        const isImg = item.kind === 'image' || item.kind === 'podcast_cover';
        const mediaInput = typeof item.source === 'string'
            ? { url: item.source }
            : item.source;
        const payload = isImg
            ? { image: mediaInput, mimetype: item.mimetype }
            : { audio: mediaInput, mimetype: item.mimetype, ptt: Boolean(item.ptt) };
        const prepared = await prepareWAMessageMedia(payload, {
            upload: this.#sock.waUploadToServer
        });
        const m = isImg ? prepared.imageMessage : prepared.audioMessage;
        return {
            directPath: m.directPath,
            mediaKey: toBase64(m.mediaKey),
            fileSha256: toBase64(m.fileSha256),
            fileEncSha256: toBase64(m.fileEncSha256),
            fileLength: Number(m.fileLength || 0),
            mediaKeyTimestamp: Number(m.mediaKeyTimestamp || unixTimestampSeconds()),
            mimetype: m.mimetype || item.mimetype
        };
    }

    async build({ quoted, quotedParticipant } = {}) {
        const nowMs = Date.now();
        const fileMetadata = {};
        const mediaDetailsMetadataList = [];
        const sections = [];
        const displayBlocks = [...this._introTexts];

        for (const intro of this._introTexts) {
            sections.push({
                view_model: {
                    __typename: 'GenAISingleLayoutViewModel',
                    primitive: {
                        __typename: 'GenAIMarkdownTextUXPrimitive',
                        text: intro
                    }
                }
            });
        }

        for (let idx = 0; idx < this._items.length; idx++) {
            const item = this._items[idx];
            const uploaded = await this._uploadItem(item);
            const isImg = item.kind === 'image' || item.kind === 'podcast_cover';
            const mediaType = isImg ? 'image' : 'audio';
            const mime = uploaded.mimetype || item.mimetype || (isImg ? 'image/jpeg' : 'audio/mpeg');
            const ts = item.trackTs || item.ts || (nowMs + idx);

            let sandboxPath = item.sandboxPath;
            if (!sandboxPath) {
                if (item.kind === 'audio') {
                    sandboxPath = `sandbox://workspace/your_files/jarvis/${item.fileName}`;
                } else if (item.kind === 'podcast') {
                    sandboxPath = `sandbox://workspace/podcasts/podcast-track-${ts}/${item.fileName}`;
                } else if (item.kind === 'podcast_cover') {
                    sandboxPath = `sandbox://workspace/podcasts/podcast-track-${ts}/cover/${item.fileName}`;
                } else {
                    sandboxPath = `sandbox://workspace/imagine_media/${ts}/${item.fileName}`;
                }
            }

            const mediaDetailsId = sha256Hex(`${sandboxPath}:${uploaded.fileEncSha256}:${idx}`);
            const jarvisUrl = `jarvis-media://${sha256Hex(`${sandboxPath}:${uploaded.directPath}`)}`;

            const botMedia = {
                fileSha256: uploaded.fileSha256,
                mediaKey: uploaded.mediaKey,
                fileEncSha256: uploaded.fileEncSha256,
                directPath: uploaded.directPath,
                mediaKeyTimestamp: uploaded.mediaKeyTimestamp,
                mimetype: mime
            };

            mediaDetailsMetadataList.push({
                id: mediaDetailsId,
                highResMedia: botMedia,
                previewMedia: botMedia
            });

            fileMetadata[sandboxPath] = {
                content_hash: uploaded.fileSha256,
                encrypted_media: {
                    direct_path: uploaded.directPath,
                    file_enc_sha256_b64: uploaded.fileEncSha256,
                    file_length: uploaded.fileLength,
                    file_sha256_b64: uploaded.fileSha256,
                    media_key_b64: uploaded.mediaKey,
                    media_key_timestamp_ms: uploaded.mediaKeyTimestamp,
                    media_transport: 'mmg',
                    media_type: mediaType,
                    mime_type: mime
                },
                filename: item.fileName,
                mime_type: mime,
                size_bytes: uploaded.fileLength,
                url: jarvisUrl
            };

            displayBlocks.push(`![${item.title}](${sandboxPath})`);

            if (item.caption) {
                sections.push({
                    view_model: {
                        __typename: 'GenAISingleLayoutViewModel',
                        primitive: {
                            __typename: 'GenAIMarkdownTextUXPrimitive',
                            text: item.caption
                        }
                    }
                });
            }

            sections.push({
                view_model: {
                    __typename: 'GenAISingleLayoutViewModel',
                    primitive: {
                        __typename: 'GenAIMarkdownTextUXPrimitive',
                        text: isImg ? `Photo: \u2068${item.title}\u2069` : `Audio: \u2068${item.title}\u2069`
                    }
                }
            });

            if (isImg) {
                sections.push({
                    view_model: {
                        __typename: 'GenAISingleLayoutViewModel',
                        primitive: {
                            __typename: 'GenAIMarkdownTextUXPrimitive',
                            text: 'El contenido multimedia de este mensaje se puede ver en \u2068WhatsApp\u2069 en un dispositivo compatible.'
                        }
                    }
                });
            }
        }

        const assistantMsgId = crypto.randomUUID();
        const jarvisEnvelope = {
            envelope_version: 1,
            file_metadata: fileMetadata,
            stream_event_row: {
                display_text: displayBlocks.join('\n\n'),
                display_text_ready: true,
                display_text_updated_at_ms: nowMs,
                event_name: 'message.assistant',
                is_thread: true,
                message_id: `assistant-msg-${assistantMsgId}`,
                occurred_at_ms: nowMs,
                parent_agent_id: this._parentAgentId,
                payload: {},
                reply_to_message_id: `assistant-msg-${assistantMsgId}`,
                resources: [],
                role: 'assistant',
                seq: 1,
                session_id: this._sessionId,
                transcript_surface: 'main_chat',
                visibility: 'public'
            }
        };

        const unifiedJson = {
            response_id: this._responseId,
            sections,
            passthrough_payload: {
                __typename: 'iEnzCommandTestAuthJobFetch',
                envelope_schema_version: '1',
                jarvis_envelope: JSON.stringify(jarvisEnvelope)
            }
        };

        const quotedInfo = quoted
            ? {
                  stanzaId: quoted?.key?.id || quoted?.id,
                  participant: quotedParticipant || quoted?.key?.participant || quoted?.participant || quoted?.key?.remoteJid,
                  quotedMessage: typeof quoted === 'object' ? (quoted.message ?? quoted) : undefined
              }
            : {};

        const message = {
            messageContextInfo: {
                messageSecret: crypto.randomBytes(32),
                botMetadata: {
                    verificationMetadata: this._verification || verificationMetadata(),
                    unifiedResponseMutation: {
                        mediaDetailsMetadataList
                    }
                },
                limitSharingV2: {
                    sharingLimited: false,
                    trigger: 1,
                    limitSharingSettingTimestamp: nowMs,
                    initiatedByMe: true
                }
            },
            botForwardedMessage: {
                message: {
                    richResponseMessage: {
                        messageType: 1,
                        unifiedResponse: {
                            data: Buffer.from(JSON.stringify(unifiedJson))
                        },
                        contextInfo: {
                            forwardingScore: this._forwardingScore,
                            isForwarded: true,
                            forwardedAiBotMessageInfo: {
                                botJid: this._botJid
                            },
                            forwardOrigin: this._forwardOrigin,
                            botMessageSharingInfo: {
                                forwardScore: this._forwardingScore
                            },
                            ...quotedInfo,
                            ...this._extraContextInfo
                        }
                    }
                }
            }
        };

        return { message, unifiedJson, jarvisEnvelope };
    }

    async send(jid, { bypassDownload = true, messageId, quoted, quotedParticipant, additionalNodes = [] } = {}) {
        const { message } = await this.build({ quoted, quotedParticipant });
        const id = messageId || newRichId(this.#sock);

        await this.#sock.relayMessage(jid, message, {
            messageId: id,
            additionalNodes,
            __noBypass: true
        });

        if (bypassDownload) {
            try {
                await this.#sock.relayMessage(jid, buildRichEdit(jid, id, message), {
                    messageId: newRichId(this.#sock),
                    additionalNodes,
                    __noBypass: true
                });
            } catch (err) {
                this.#sock.logger?.warn?.({ error: err?.message }, '[Kage-Baileys] Error en edición bypassDownload de JarvisRich');
            }
        }

        return {
            key: { remoteJid: jid, fromMe: true, id },
            message
        };
    }
}

export async function sendJarvisRich(sock, jid, config = {}, opts = {}) {
    const builder = config instanceof JarvisRich ? config : new JarvisRich(sock, config);
    if (!(config instanceof JarvisRich)) {
        if (config.text) builder.addText(config.text);
        if (Array.isArray(config.texts)) config.texts.forEach((t) => builder.addText(t));
        if (config.audio) {
            const audios = Array.isArray(config.audio) ? config.audio : [config.audio];
            for (const a of audios) {
                if (typeof a === 'string' || Buffer.isBuffer(a)) builder.addAudio(a);
                else if (a?.directPath && a?.mediaKey) builder.addUploadedMedia({ kind: 'audio', ...a });
                else if (a?.source || a?.url) builder.addAudio(a.source || a.url, a);
            }
        }
        if (config.podcast) {
            const podcasts = Array.isArray(config.podcast) ? config.podcast : [config.podcast];
            for (const p of podcasts) {
                if (typeof p === 'string' || Buffer.isBuffer(p)) builder.addPodcast(p);
                else if (p?.directPath && p?.mediaKey) builder.addUploadedMedia({ kind: 'podcast', ...p });
                else if (p?.source || p?.url) builder.addPodcast(p.source || p.url, p);
            }
        }
        if (config.images || config.image) {
            const imgs = [].concat(config.image || [], config.images || []);
            for (const img of imgs) {
                if (typeof img === 'string' || Buffer.isBuffer(img)) builder.addImage(img);
                else if (img?.directPath && img?.mediaKey) builder.addUploadedMedia({ kind: 'image', ...img });
                else if (img?.source || img?.url) builder.addImage(img.source || img.url, img);
            }
        }
        if (Array.isArray(config.uploadedMedia)) {
            for (const item of config.uploadedMedia) builder.addUploadedMedia(item);
        }
    }
    return builder.send(jid, opts);
}

export function decodeUnifiedData(data) {
    if (!data) return null;
    try {
        const str = Buffer.isBuffer(data) || data instanceof Uint8Array
            ? Buffer.from(data).toString('utf-8')
            : Buffer.from(String(data), 'base64').toString('utf-8');
        return JSON.parse(str);
    } catch {
        try {
            return JSON.parse(String(data));
        } catch {
            return null;
        }
    }
}

export function decodeJarvisEnvelope(msg) {
    const raw = msg?.message ?? msg;
    if (!raw || typeof raw !== 'object') return null;
    const rich =
        raw?.botForwardedMessage?.message?.richResponseMessage ??
        raw?.botForwardedMessage?.richResponseMessage ??
        raw?.richResponseMessage ??
        raw?.protocolMessage?.editedMessage?.botForwardedMessage?.message?.richResponseMessage ??
        raw?.protocolMessage?.editedMessage?.richResponseMessage;

    const unified = rich?.unifiedResponse?.data ? decodeUnifiedData(rich.unifiedResponse.data) : null;
    const passthrough = unified?.passthrough_payload || null;
    const envelope = passthrough?.jarvis_envelope ? safeJsonParse(passthrough.jarvis_envelope) : null;
    const mediaDetails = raw?.messageContextInfo?.botMetadata?.unifiedResponseMutation?.mediaDetailsMetadataList ?? [];

    if (!envelope && !mediaDetails.length && !passthrough) return null;

    const fileMetadata = envelope?.file_metadata || {};
    const displayText = envelope?.stream_event_row?.display_text || '';
    const embeddedRefs = [];
    const mdRe = /!\[([^\]]*)\]\((sandbox:\/\/[^)]+)\)/g;
    let m;
    while ((m = mdRe.exec(displayText)) !== null) {
        const sandboxPath = m[2];
        const meta = fileMetadata[sandboxPath] || null;
        const kind = sandboxPath.includes('/podcasts/') && !sandboxPath.includes('/cover/')
            ? 'podcast'
            : (sandboxPath.includes('/cover/') ? 'podcast_cover' : (meta?.encrypted_media?.media_type || (sandboxPath.endsWith('.mp3') ? 'audio' : 'image')));
        embeddedRefs.push({
            title: m[1],
            kind,
            sandboxPath,
            filename: meta?.filename || sandboxPath.split('/').pop(),
            mimeType: meta?.mime_type || meta?.encrypted_media?.mime_type || '',
            sizeBytes: meta?.size_bytes || meta?.encrypted_media?.file_length || 0,
            url: meta?.url || '',
            encryptedMedia: meta?.encrypted_media || null
        });
    }

    return {
        responseId: unified?.response_id || null,
        typename: passthrough?.__typename || null,
        schemaVersion: passthrough?.envelope_schema_version || null,
        displayText,
        cleanText: displayText.replace(mdRe, '').replace(/\n{3,}/g, '\n\n').trim(),
        streamEvent: envelope?.stream_event_row || null,
        fileMetadata,
        media: embeddedRefs,
        mediaDetailsMetadataList: mediaDetails,
        envelope,
        unified
    };
}

export async function downloadJarvisMedia(mediaEntry) {
    const enc = mediaEntry?.encryptedMedia || mediaEntry?.encrypted_media || mediaEntry?.highResMedia || mediaEntry?.previewMedia || mediaEntry;
    if (!enc) throw new Error('No se encontraron metadatos cifrados del archivo multimedia');
    const directPath = enc.direct_path || enc.directPath;
    const mediaKeyRaw = enc.media_key_b64 || enc.mediaKey;
    const mime = enc.mime_type || enc.mimetype || '';
    const mediaType = enc.media_type || (mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'video' : mime.startsWith('image/') ? 'image' : 'document');
    if (!directPath || !mediaKeyRaw) {
        throw new Error('Faltan directPath o mediaKey para descargar el medio');
    }
    const stream = await downloadContentFromMessage(
        {
            directPath,
            mediaKey: Buffer.isBuffer(mediaKeyRaw) ? mediaKeyRaw : Buffer.from(String(mediaKeyRaw), 'base64'),
            url: `https://mmg.whatsapp.net${directPath}`
        },
        mediaType
    );
    return toStreamBuffer(stream);
}

export function readAnyMessage(msg) {
    const raw = msg?.message ?? msg;
    if (!raw || typeof raw !== 'object') return null;

    const normalized = normalizeMessageContent(raw) ?? raw;
    const extracted = extractMessageContent(raw) ?? normalized;
    const jarvis = decodeJarvisEnvelope(raw);
    const rich =
        raw?.botForwardedMessage?.message?.richResponseMessage ??
        raw?.botForwardedMessage?.richResponseMessage ??
        normalized?.richResponseMessage ??
        raw?.richResponseMessage;
    const unified = rich?.unifiedResponse?.data ? decodeUnifiedData(rich.unifiedResponse.data) : null;

    const interactive =
        extracted?.interactiveMessage ??
        normalized?.interactiveMessage ??
        raw?.interactiveMessage;

    const texts = [];
    const pushText = (v) => {
        if (typeof v === 'string' && v.trim()) texts.push(v.trim());
    };

    pushText(extracted?.conversation);
    pushText(extracted?.extendedTextMessage?.text);
    pushText(extracted?.imageMessage?.caption);
    pushText(extracted?.videoMessage?.caption);
    pushText(extracted?.documentMessage?.caption);
    pushText(extracted?.buttonsMessage?.contentText);
    pushText(extracted?.buttonsResponseMessage?.selectedDisplayText);
    pushText(extracted?.listMessage?.title);
    pushText(extracted?.listMessage?.description);
    pushText(extracted?.listResponseMessage?.title);
    pushText(extracted?.templateButtonReplyMessage?.selectedDisplayText);
    pushText(extracted?.pollCreationMessage?.name);
    pushText(extracted?.pollCreationMessageV3?.name);
    pushText(interactive?.header?.title);
    pushText(interactive?.body?.text);
    pushText(interactive?.footer?.text);

    if (jarvis?.displayText) {
        pushText(jarvis.displayText);
    } else if (Array.isArray(unified?.sections)) {
        for (const sec of unified.sections) {
            const prims = Array.isArray(sec?.view_model?.primitives)
                ? sec.view_model.primitives
                : (sec?.view_model?.primitive ? [sec.view_model.primitive] : []);
            for (const p of prims) {
                pushText(p?.text || p?.title || p?.payload);
            }
        }
    }

    if (Array.isArray(rich?.submessages)) {
        for (const sub of rich.submessages) {
            pushText(sub?.messageText);
        }
    }

    let interactiveResponse = null;
    if (extracted?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson) {
        interactiveResponse = safeJsonParse(extracted.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson);
        pushText(extracted.interactiveResponseMessage.body?.text);
    }

    const buttons = (interactive?.nativeFlowMessage?.buttons ?? []).map((b) => ({
        name: b?.name || '',
        params: safeJsonParse(b?.buttonParamsJson)
    }));

    const uniqueTexts = [...new Set(texts)];

    return {
        text: uniqueTexts.join('\n'),
        lines: uniqueTexts,
        jarvis,
        unified,
        rich,
        interactive,
        interactiveResponse,
        buttons,
        media: jarvis?.media ?? [],
        mediaDetailsMetadataList: raw?.messageContextInfo?.botMetadata?.unifiedResponseMutation?.mediaDetailsMetadataList ?? [],
        verificationMetadata: raw?.messageContextInfo?.botMetadata?.verificationMetadata ?? null,
        limitSharingV2: raw?.messageContextInfo?.limitSharingV2 ?? null,
        raw
    };
}
