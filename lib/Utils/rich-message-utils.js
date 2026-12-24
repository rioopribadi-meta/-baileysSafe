/**
 * Lia@Changes 09-04-26 [WIP]
 * Adds support for tables and code blocks with richResponseMessage (wrapped inside botForwardedMessage).
 *
 * Claude@Changes 18-06-26
 * Adds `richMessage` support: title, table, source, image, video, reels, post, suggest, tip, text.
 * Uses the same richResponseMessage/unifiedResponse pipeline as the existing richResponse feature.
 *
 * If you use or copy this code, please credit my name or project. AND DO NOT CHANGE THIS NOTE
 */
import { getRandomValues, randomUUID } from 'crypto';
import { LEXER_REGEX } from '../Defaults/index.js';
import { LANGUAGE_KEYWORDS } from '../WABinary/constants.js';
import { CodeHighlightType, RichSubMessageType } from '../Types/RichType.js';
import { proto } from '../../WAProto/index.js';
import { unixTimestampSeconds } from './generics.js';
const NOOP = new Set([]);
export const tokenizeCode = (code, language = 'javascript') => {
    const keywords = LANGUAGE_KEYWORDS[language] || NOOP;
    const blocks = [];
    LEXER_REGEX.lastIndex = 0;
    let match;
    while ((match = LEXER_REGEX.exec(code)) !== null) {
        if (match[1]) {
            blocks.push({ highlightType: CodeHighlightType.COMMENT, codeContent: match[1] });
        }
        else if (match[2]) {
            blocks.push({ highlightType: CodeHighlightType.STRING, codeContent: match[2] });
        }
        else if (match[3]) {
            blocks.push({
                highlightType: keywords.has(match[3]) ? CodeHighlightType.KEYWORD : CodeHighlightType.METHOD,
                codeContent: match[3],
            });
        }
        else if (match[4]) {
            blocks.push({
                highlightType: keywords.has(match[4]) ? CodeHighlightType.KEYWORD : CodeHighlightType.DEFAULT,
                codeContent: match[4],
            });
        }
        else if (match[5]) {
            blocks.push({ highlightType: CodeHighlightType.NUMBER, codeContent: match[5] });
        }
        else {
            blocks.push({ highlightType: CodeHighlightType.DEFAULT, codeContent: match[6] });
        }
    }
    return blocks;
};
// Lia@Changes 09-04-26 --- Inject buffer into unifiedResponse.data to support proper rendering of rich messages (ex: tables and code blocks)
export const toUnified = (submessages, uuid) => ({
    response_id: uuid || randomUUID(),
    sections: submessages.map((submessage, index) => {
        switch (submessage.messageType) {
            case RichSubMessageType.CODE:
                const codeMetadata = submessage.codeMetadata;
                return {
                    view_model: {
                        primitive: {
                            language: codeMetadata.codeLanguage,
                            code_blocks: codeMetadata.codeBlocks.map((block) => ({ content: block.codeContent, type: CodeHighlightType[block.highlightType] })),
                            __typename: 'GenAICodeUXPrimitive'
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                };
            case RichSubMessageType.CONTENT_ITEMS:
                return {};
            case RichSubMessageType.INLINE_IMAGE:
                const imageMetadata = submessage.imageMetadata;
                return {
                    view_model: {
                        primitive: {
                            image_url: imageMetadata.imageUrl,
                            caption: imageMetadata.imageText,
                            alignment: imageMetadata.alignment,
                            tap_link_url: imageMetadata.tapLinkUrl,
                            __typename: 'GenAIImageUXPrimitive'
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                };
            case RichSubMessageType.LATEX:
                return {};
            case RichSubMessageType.TABLE:
                const tableMetadata = submessage.tableMetadata;
                return {
                    view_model: {
                        primitive: {
                            title: tableMetadata.title,
                            rows: tableMetadata.rows.map((row) => ({
                                is_header: row.isHeading,
                                cells: row.items,
                                markdown_cells: row.items.map((item) => ({ text: item }))
                            })),
                            __typename: 'GenATableUXPrimitive'
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                };
            case RichSubMessageType.TEXT:
                return {
                    view_model: {
                        primitive: {
                            text: submessage.messageText,
                            inline_entities: submessage.inlineEntities || [],
                            __typename: 'GenAIMarkdownTextUXPrimitive'
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                };
            case RichSubMessageType.SOURCE_LIST:
                const sourceMetadata = submessage.sourceMetadata;
                return {
                    view_model: {
                        primitive: {
                            title: sourceMetadata.title,
                            sources: sourceMetadata.sources.map((src) => ({
                                icon_url: src.icon,
                                url: src.url,
                                label: src.label
                            })),
                            __typename: 'GenAISourceListUXPrimitive'
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                };
            case RichSubMessageType.VIDEO:
                const videoMetadata = submessage.videoMetadata;
                return {
                    view_model: {
                        primitive: {
                            video_url: videoMetadata.url,
                            duration_seconds: videoMetadata.duration,
                            __typename: 'GenAIVideoUXPrimitive'
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                };
            case RichSubMessageType.REELS:
                const reelsMetadata = submessage.reelsMetadata;
                return {
                    view_model: {
                        primitive: {
                            items: reelsMetadata.items.map((reel) => ({
                                username: reel.username,
                                profile_url: reel.profileUrl,
                                thumbnail: reel.thumbnail,
                                url: reel.url,
                                title: reel.title,
                                like_count: reel.like,
                                share_count: reel.share,
                                view_count: reel.view,
                                source: reel.source,
                                verified: !!reel.verified
                            })),
                            __typename: 'GenAIReelsCarouselUXPrimitive'
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                };
            case RichSubMessageType.POST:
                const postMetadata = submessage.postMetadata;
                return {
                    view_model: {
                        primitive: {
                            items: postMetadata.items.map((post) => ({
                                profile_url: post.profileUrl,
                                username: post.username,
                                title: post.title,
                                subtitle: post.subtitle,
                                caption: post.caption,
                                verified: !!post.verified,
                                url: post.url,
                                thumbnail: post.thumbnail,
                                source: post.source,
                                footer: post.footer,
                                deeplink: post.deeplink,
                                icon_url: post.icon,
                                orientation: post.orientation,
                                post_type: post.postType,
                                comment_count: post.comment,
                                share_count: post.share,
                                like_count: post.like
                            })),
                            __typename: 'GenAIPostCarouselUXPrimitive'
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                };
            case RichSubMessageType.SUGGEST:
                const suggestMetadata = submessage.suggestMetadata;
                return {
                    view_model: {
                        primitive: {
                            pills: suggestMetadata.pills.map((label) => ({ label })),
                            __typename: 'GenAISuggestedPillsUXPrimitive'
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                };
            case RichSubMessageType.TIP:
                return {
                    view_model: {
                        primitive: {
                            text: submessage.messageText,
                            __typename: 'GenAITipUXPrimitive'
                        },
                        __typename: 'GenAISingleLayoutViewModel'
                    }
                };
        }
        return submessage;
    })
});
export const prepareRichResponseMessage = (content) => {
    const { alignment, code, contentText, disclaimerText, footerText, headerText, imageText, inlineImage, inlineVideo, items, language, latex, links, noHeading, posts, products, suggested, richResponse, table, tapLinkUrl, title } = content;
    let submessages = [];
    if (Array.isArray(richResponse)) {
        submessages = richResponse.map((submessage) => {
            if (submessage.text) {
                return {
                    messageType: RichSubMessageType.TEXT,
                    messageText: submessage.text,
                    inlineEntities: submessage.inlineEntities
                };
            }
            else if (submessage.code) {
                return {
                    messageType: RichSubMessageType.CODE,
                    codeMetadata: {
                        codeLanguage: submessage.language,
                        codeBlocks: submessage.code
                    }
                };
            }
            else if (submessage.items) {
                return {
                    messageType: RichSubMessageType.CONTENT_ITEMS,
                    contentItemsMetadata: {
                        itemsMetadata: submessage.items,
                        contentType: proto.AIRichResponseContentItemsMetadata.ContentType.CAROUSEL
                    }
                };
            }
            else if (submessage.inlineImage) {
                return {
                    messageType: RichSubMessageType.INLINE_IMAGE,
                    imageMetadata: {
                        imageUrl: submessage.inlineImage,
                        imageText: submessage.imageText,
                        alignment: submessage.alignment,
                        tapLinkUrl: submessage.tapLinkUrl
                    }
                };
            }
            else if (submessage.inlineVideo) {
                return {
                    messageType: RichSubMessageType.TEXT,
                    messageText: 'INLINE_VIDEO'
                };
            }
            else if (submessage.latex) {
                return {
                    messageType: RichSubMessageType.LATEX,
                    latexMetadata: {
                        text: submessage.text,
                        expressions: submessage.latex
                    }
                };
            }
            else if (submessage.posts) {
                return {
                    messageType: RichSubMessageType.TEXT,
                    messageText: 'POSTS'
                };
            }
            else if (submessage.products) {
                return {
                    messageType: RichSubMessageType.TEXT,
                    messageText: 'PRODUCTS'
                };
            }
            else if (submessage.suggested) {
                return {
                    messageType: RichSubMessageType.TEXT,
                    messageText: 'SUGGESTED_PROMPT'
                };
            }
            else if (submessage.table) {
                return {
                    messageType: RichSubMessageType.TABLE,
                    tableMetadata: {
                        title: submessage.title,
                        rows: submessage.table
                    }
                };
            }
            return submessage;
        });
    }
    else {
        if (headerText) {
            submessages.push({
                messageType: RichSubMessageType.TEXT,
                messageText: headerText
            });
        }
        if (contentText) {
            submessages.push({
                messageType: RichSubMessageType.TEXT,
                messageText: contentText
            });
        }
        if (code) {
            language ||= 'javascript';
            submessages.push({
                messageType: RichSubMessageType.CODE,
                codeMetadata: {
                    codeLanguage: language,
                    codeBlocks: tokenizeCode(code, language)
                }
            });
        }
        if (items) {
            submessages.push({
                messageType: RichSubMessageType.CONTENT_ITEMS,
                contentItemsMetadata: {
                    itemsMetadata: items,
                    contentType: proto.AIRichResponseContentItemsMetadata.ContentType.CAROUSEL
                }
            });
        }
        if (inlineImage) {
            submessages.push({
                messageType: RichSubMessageType.INLINE_IMAGE,
                imageMetadata: {
                    imageUrl: inlineImage,
                    imageText,
                    alignment,
                    tapLinkUrl
                }
            });
        }
        if (inlineVideo) {
            submessages.push({
                messageType: RichSubMessageType.TEXT,
                messageText: 'INLINE_VIDEO'
            });
        }
        if (latex) {
            submessages.push({
                messageType: RichSubMessageType.LATEX,
                latexMetadata: {
                    text,
                    expressions: latex
                }
            });
        }
        if (links) {
            links.forEach((linkField, index) => {
                const prefix = 'SS_' + index;
                const url = linkField.url || DONATE_URL;
                const sources = linkField.sources?.map((sourceField) => ({
                    source_type: 'THIRD_PARTY',
                    source_display_name: sourceField.displayName || 'Donate',
                    source_subtitle: sourceField.subtitle || 'Saweria',
                    source_url: sourceField.url || url
                }));
                submessages.push({
                    messageType: RichSubMessageType.TEXT,
                    messageText: linkField.text + ` {{${prefix}}}¹{{/${prefix}}} `,
                    inlineEntities: [{
                            key: prefix,
                            metadata: {
                                reference_id: index + 1,
                                reference_url: url,
                                reference_title: linkField.title || 'For Donation via Saweria',
                                reference_display_name: linkField.displayName || 'Donation',
                                sources: sources || [],
                                __typename: 'GenAISearchCitationItem'
                            }
                        }]
                });
            });
        }
        if (posts) {
            submessages.push({
                messageType: RichSubMessageType.TEXT,
                messageText: 'POSTS'
            });
        }
        if (products) {
            submessages.push({
                messageType: RichSubMessageType.TEXT,
                messageText: 'PRODUCTS'
            });
        }
        if (suggested) {
            submessages.push({
                messageType: RichSubMessageType.TEXT,
                messageText: 'SUGGESTED_PROMPT'
            });
        }
        if (table) {
            submessages.push({
                messageType: RichSubMessageType.TABLE,
                tableMetadata: {
                    title,
                    rows: table.map((items, index) => ({
                        isHeading: !noHeading && index == 0,
                        items
                    }))
                }
            });
        }
        if (footerText) {
            submessages.push({
                messageType: RichSubMessageType.TEXT,
                messageText: footerText
            });
        }
    }
    const uuid = randomUUID();
    const unified = toUnified(submessages, uuid);
    const richResponseMessage = proto.AIRichResponseMessage.create({
        submessages,
        messageType: proto.AIRichResponseMessageType.AI_RICH_RESPONSE_TYPE_STANDARD,
        unifiedResponse: {
            data: Buffer.from(JSON.stringify(unified)) // Lia@Note 25-04-26 --- Expects "ArrayBufferLike"
        },
        contextInfo: {
            isForwarded: true,
            forwardingScore: 1,
            forwardedAiBotMessageInfo: { botJid: '867051314767696@bot' },
            forwardOrigin: 4
        }
    });
    const message = wrapToBotForwardedMessage(richResponseMessage);
    const botMetadata = message.messageContextInfo.botMetadata;
    // Lia@Note 13-05-26 --- Add disclaimer text on richResponseMessage
    if (disclaimerText) {
        botMetadata.messageDisclaimerText = disclaimerText;
    }
    // Lia@Note 15-05-26 --- Add responseId from unified directly to botMetadata
    botMetadata.botResponseId = uuid;
    return message;
};
/**
 * Claude@Note 18-06-26 --- parses a "url|durationSeconds" shorthand string used by the `video` field
 * eg. 'https://example.com/video.mp4|10' -> { url: 'https://example.com/video.mp4', duration: 10 }
 */
const parseVideoShorthand = (video) => {
    if (typeof video !== 'string') {
        return video || {};
    }
    const [url, duration] = video.split('|');
    return {
        url,
        duration: duration !== undefined ? Number(duration) : undefined
    };
};
/**
 * Claude@Note 18-06-26 --- builds a richResponseMessage from the simplified `richMessage` shape:
 * { title, table, source, image, video, reels, post, suggest, tip, text }
 * Reuses the same richResponseMessage/unifiedResponse/botForwardedMessage pipeline as
 * prepareRichResponseMessage so it renders through the existing client-side handler.
 */
export const prepareRichMessage = (content) => {
    const { title, table, source, image, video, reels, post, suggest, tip, text, noHeading, disclaimerText } = content;
    const submessages = [];
    if (title) {
        submessages.push({
            messageType: RichSubMessageType.TEXT,
            messageText: title
        });
    }
    if (table) {
        submessages.push({
            messageType: RichSubMessageType.TABLE,
            tableMetadata: {
                rows: table.map((items, index) => ({
                    isHeading: !noHeading && index === 0,
                    items
                }))
            }
        });
    }
    if (source) {
        submessages.push({
            messageType: RichSubMessageType.SOURCE_LIST,
            sourceMetadata: {
                sources: source.map(([icon, url, label]) => ({ icon, url, label }))
            }
        });
    }
    if (image) {
        submessages.push({
            messageType: RichSubMessageType.INLINE_IMAGE,
            imageMetadata: {
                imageUrl: image
            }
        });
    }
    if (video) {
        submessages.push({
            messageType: RichSubMessageType.VIDEO,
            videoMetadata: parseVideoShorthand(video)
        });
    }
    if (reels) {
        submessages.push({
            messageType: RichSubMessageType.REELS,
            reelsMetadata: {
                items: reels.map((reel) => ({
                    username: reel.username,
                    profileUrl: reel.profile_url,
                    thumbnail: reel.thumbnail,
                    url: reel.url,
                    title: reel.title,
                    like: reel.like,
                    share: reel.share,
                    view: reel.view,
                    source: reel.source,
                    verified: reel.verified
                }))
            }
        });
    }
    if (post) {
        submessages.push({
            messageType: RichSubMessageType.POST,
            postMetadata: {
                items: post.map((p) => ({
                    profileUrl: p.profile_url,
                    username: p.username,
                    title: p.title,
                    subtitle: p.subtitle,
                    caption: p.caption,
                    verified: p.verified,
                    url: p.url,
                    thumbnail: p.thumbnail,
                    source: p.source,
                    footer: p.footer,
                    deeplink: p.deeplink,
                    icon: p.icon,
                    orientation: p.orientation,
                    postType: p.post_type,
                    comment: p.comment,
                    share: p.share,
                    like: p.like
                }))
            }
        });
    }
    if (suggest) {
        submessages.push({
            messageType: RichSubMessageType.SUGGEST,
            suggestMetadata: {
                pills: suggest
            }
        });
    }
    if (tip) {
        submessages.push({
            messageType: RichSubMessageType.TIP,
            messageText: tip
        });
    }
    if (text) {
        submessages.push({
            messageType: RichSubMessageType.TEXT,
            messageText: text
        });
    }
    const uuid = randomUUID();
    const unified = toUnified(submessages, uuid);
    const richResponseMessage = proto.AIRichResponseMessage.create({
        submessages,
        messageType: proto.AIRichResponseMessageType.AI_RICH_RESPONSE_TYPE_STANDARD,
        unifiedResponse: {
            data: Buffer.from(JSON.stringify(unified))
        },
        contextInfo: {
            isForwarded: true,
            forwardingScore: 1,
            forwardedAiBotMessageInfo: { botJid: '867051314767696@bot' },
            forwardOrigin: 4
        }
    });
    const message = wrapToBotForwardedMessage(richResponseMessage);
    const botMetadata = message.messageContextInfo.botMetadata;
    if (disclaimerText) {
        botMetadata.messageDisclaimerText = disclaimerText;
    }
    botMetadata.botResponseId = uuid;
    return message;
};
// Lia@Note 17-04-26 --- signature and certificateChain for proofs[] field
export const botMetadataSignature = () => {
    const signature = new Uint8Array(64);
    getRandomValues(signature);
    return signature;
};
export const botMetadataCertificate = (length = 685) => {
    const certificate = new Uint8Array(length);
    certificate[0] = 48;
    certificate[1] = 130;
    getRandomValues(certificate.subarray(2));
    return certificate;
};
export const wrapToBotForwardedMessage = (richResponseMessage) => ({
    messageContextInfo: {
        botMetadata: {
            // Lia@Note 09-04-26 --- TODO: Fill verificationMetadata field
            verificationMetadata: {
                proofs: [
                    {
                        certificateChain: [
                            botMetadataCertificate(),
                            botMetadataCertificate(892)
                        ],
                        version: 1,
                        useCase: 1,
                        signature: botMetadataSignature()
                    }
                ]
            }
        }
    },
    botForwardedMessage: {
        message: { richResponseMessage }
    }
});
//# sourceMappingURL=rich-message-utils.js.map