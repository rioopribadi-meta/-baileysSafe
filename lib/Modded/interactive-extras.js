/* Distribución mantenida de Kage-Baileys por xrljosedv. Los avisos y licencias originales se conservan en LICENSE y NOTICE.md. */
/*
 * Kage-Baileys Modded — Helpers Interactivos Extra (review_and_pay, botones, listas, carruseles)
 */

import crypto from 'node:crypto';
import { generateWAMessageFromContent, prepareWAMessageMedia } from '../Utils/messages.js';

export function buildReviewAndPay({
    referenceId = `KAGE_${Date.now()}`,
    currency = 'PEN',
    totalAmount = 100,
    offset = 100,
    title = 'Detalles de la Cuenta',
    body = '',
    footer = 'kage-baileys',
    itemName = 'Producto',
    quantity = 1,
    itemAmount,
    subtitle = '',
    orderType = 'PAYMENT_REQUEST',
    paymentSettings = [],
    additionalNote = '',
    jpegThumbnail,
    extraButtons = [],
    contextInfo = {}
} = {}) {
    const value = Math.round(Number(totalAmount) || 0);
    const unitVal = itemAmount != null ? Math.round(Number(itemAmount)) : value;
    const params = {
        reference_id: String(referenceId),
        type: 'digital-goods',
        payment_type: 'upi',
        currency: String(currency).toUpperCase(),
        total_amount: { value, offset },
        order: {
            status: 'payment_requested',
            subtotal: { value, offset },
            order_type: orderType,
            items: [
                {
                    retailer_id: String(referenceId),
                    name: String(itemName),
                    amount: { value: unitVal, offset },
                    quantity: Number(quantity) || 1
                }
            ]
        },
        ...(additionalNote ? { additional_note: String(additionalNote) } : {}),
        ...(paymentSettings.length ? { payment_settings: paymentSettings } : {})
    };

    const buttons = [
        {
            name: 'review_and_pay',
            buttonParamsJson: JSON.stringify(params)
        },
        ...extraButtons
    ];

    const header = {
        title: String(title),
        subtitle: String(subtitle),
        hasMediaAttachment: Boolean(jpegThumbnail)
    };
    if (jpegThumbnail) {
        header.jpegThumbnail = Buffer.isBuffer(jpegThumbnail)
            ? jpegThumbnail
            : Buffer.from(String(jpegThumbnail), 'base64');
    }

    return {
        viewOnceMessage: {
            message: {
                messageContextInfo: {
                    deviceListMetadata: {},
                    deviceListMetadataVersion: 2,
                    messageSecret: crypto.randomBytes(32)
                },
                interactiveMessage: {
                    header,
                    body: { text: String(body) },
                    footer: { text: String(footer) },
                    nativeFlowMessage: {
                        buttons,
                        messageParamsJson: '{}',
                        messageVersion: 1
                    },
                    ...(Object.keys(contextInfo).length ? { contextInfo } : {})
                }
            }
        }
    };
}

export async function sendReviewAndPay(sock, jid, config = {}, options = {}) {
    if (!sock) throw new Error('Se requiere el socket de WhatsApp');
    const payload = buildReviewAndPay(config);
    const msg = generateWAMessageFromContent(jid, payload, { quoted: options.quoted, userJid: sock?.user?.id });
    await sock.relayMessage(jid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [
            {
                tag: 'biz',
                attrs: {},
                content: [
                    {
                        tag: 'interactive',
                        attrs: { type: 'native_flow', v: '1' },
                        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
                    }
                ]
            },
            ...(options.additionalNodes || [])
        ]
    });
    return msg;
}

export async function sendInteractiveButtons(sock, jid, {
    title = '',
    subtitle = '',
    body = '',
    footer = '',
    image,
    video,
    buttons = [],
    contextInfo = {},
    quoted
} = {}) {
    if (!sock) throw new Error('Se requiere el socket de WhatsApp');
    let header = { title, subtitle, hasMediaAttachment: false };
    if (image || video) {
        const media = await prepareWAMessageMedia(
            image ? { image: typeof image === 'string' ? { url: image } : image } : { video: typeof video === 'string' ? { url: video } : video },
            { upload: sock.waUploadToServer }
        );
        header = {
            title,
            subtitle,
            hasMediaAttachment: true,
            ...(media.imageMessage ? { imageMessage: media.imageMessage } : {}),
            ...(media.videoMessage ? { videoMessage: media.videoMessage } : {})
        };
    }

    const mappedButtons = buttons.map((b, i) => {
        if (b?.name && b?.buttonParamsJson !== undefined) {
            return {
                name: b.name,
                buttonParamsJson: typeof b.buttonParamsJson === 'string' ? b.buttonParamsJson : JSON.stringify(b.buttonParamsJson)
            };
        }
        const display_text = b?.displayText || b?.text || b?.title || `Botón ${i + 1}`;
        if (b?.url) return { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text, url: b.url, merchant_url: b.url }) };
        if (b?.copy || b?.copyCode) return { name: 'cta_copy', buttonParamsJson: JSON.stringify({ display_text, copy_code: b.copy || b.copyCode }) };
        if (b?.call || b?.phone) return { name: 'cta_call', buttonParamsJson: JSON.stringify({ display_text, phone_number: b.call || b.phone }) };
        if (b?.sections) return { name: 'single_select', buttonParamsJson: JSON.stringify({ title: display_text, sections: b.sections }) };
        return { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text, id: b?.id || `btn_${i}` }) };
    });

    const msg = generateWAMessageFromContent(
        jid,
        {
            viewOnceMessage: {
                message: {
                    messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                    interactiveMessage: {
                        header,
                        body: { text: String(body) },
                        footer: { text: String(footer) },
                        nativeFlowMessage: {
                            buttons: mappedButtons,
                            messageParamsJson: '{}',
                            messageVersion: 1
                        },
                        ...(Object.keys(contextInfo).length ? { contextInfo } : {})
                    }
                }
            }
        },
        { quoted, userJid: sock?.user?.id }
    );

    await sock.relayMessage(jid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [
            {
                tag: 'biz',
                attrs: {},
                content: [
                    {
                        tag: 'interactive',
                        attrs: { type: 'native_flow', v: '1' },
                        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
                    }
                ]
            }
        ]
    });
    return msg;
}
