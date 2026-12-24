import makeWASocket from './Socket/index.js';

export * from '../WAProto/index.js';
export * from './Utils/index.js';
export * from './Types/index.js';
export * from './Store/index.js';
export * from './Defaults/index.js';
export * from './WABinary/index.js';
export * from './WAM/index.js';
export * from './WAUSync/index.js';
export * from './MessageBuilder/index.js';
export * from './MessageBuilder/extras.js';
export * from './MessageBuilder/metaai.js';
export * from './MessageBuilder/bot-signature.js';
export * from './Modded/index.js';
export * from './Voip/index.js';
export const cargarExtrasKage = async () => ({
    message_builder: await import('./MessageBuilder/index.js'),
    ...(await import('./Voip/index.js'))
});
export { makeWASocket };
export default makeWASocket;
export { tokenizeCode } from './Utils/rich-message-utils.js';
