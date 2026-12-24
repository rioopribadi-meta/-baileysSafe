import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { printBanner } from '../Utils/banner.js';
import { readRichMessage } from '../MessageBuilder/extras.js';
import { prepareModernMessageContent } from '../Utils/modern-messages.js';
import { makeNewsletterStatusFetcher, makeNewsletterStatusUpdatesFetcher, makeNewsletterStatusReactionSender, makeNewsletterStatusRevokeSender, makeNewsletterStatusSender } from '../Utils/newsletter-status.js';
import { bindVoiceRecognition } from '../Utils/voice-recognition.js';
import { makeA2UIHelper } from '../Modded/a2ui.js';
import { installRichFix } from '../Modded/rich-fix.js';
import { makeRichHelper } from '../Modded/rich-send.js';
import { decodeJarvisEnvelope, downloadJarvisMedia, JarvisRich, readAnyMessage, sendJarvisRich } from '../Modded/jarvis-rich.js';
import { sendInteractiveButtons, sendReviewAndPay } from '../Modded/interactive-extras.js';
import { makeCommunitiesSocket } from './communities.js';
import { addKageExtras } from './kage-extras.js';
// export the last socket layer
const makeWASocket = (config) => {
    const newConfig = {
        ...DEFAULT_CONNECTION_CONFIG,
        ...config
    };
    printBanner(newConfig);
    const sock = makeCommunitiesSocket(newConfig);
    addKageExtras(sock, newConfig);
    bindVoiceRecognition(sock, newConfig);
    const sendMessage = sock.sendMessage.bind(sock);
    sock.sendMessage = (jid, content, options = {}) => sendMessage(jid, prepareModernMessageContent(content), options);
    sock.sendNewsletterStatus = makeNewsletterStatusSender(sock, newConfig);
    sock.sendNewsletterStatusReaction = makeNewsletterStatusReactionSender(sock);
    sock.revokeNewsletterStatus = makeNewsletterStatusRevokeSender(sock);
    sock.getNewsletterStatuses = makeNewsletterStatusFetcher(sock);
    sock.getNewsletterStatusUpdates = makeNewsletterStatusUpdatesFetcher(sock);
    installRichFix(sock);
    makeA2UIHelper(sock);
    makeRichHelper(sock);
    sock.createJarvisRich = (opts = {}) => new JarvisRich(sock, opts);
    sock.sendJarvisRich = (jid, cfg = {}, opts = {}) => sendJarvisRich(sock, jid, cfg, opts);
    sock.sendRichMediaCard = sock.sendJarvisRich;
    sock.sendReviewAndPay = (jid, cfg = {}, opts = {}) => sendReviewAndPay(sock, jid, cfg, opts);
    sock.sendInteractiveButtons = (jid, cfg = {}) => sendInteractiveButtons(sock, jid, cfg);
    sock.readRichMessage = (msg) => readRichMessage(msg);
    sock.readAnyMessage = (msg) => readAnyMessage(msg);
    sock.decodeJarvisEnvelope = (msg) => decodeJarvisEnvelope(msg);
    sock.downloadJarvisMedia = (entry) => downloadJarvisMedia(entry);
    return sock;
};
export default makeWASocket;
