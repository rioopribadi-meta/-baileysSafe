/* Distribución mantenida de Kage-Baileys por xrljosedv. Los avisos y licencias originales se conservan en LICENSE y NOTICE.md. */
export declare const encodeVarint: (value: number) => Buffer;
export declare const bytesField: (field: number, data: Uint8Array | Buffer | string) => Buffer;
export declare const stringField: (field: number, value: string) => Buffer;
export declare const varintField: (field: number, value: number) => Buffer;
export declare const writeRawField: (writer: any, rawBytes: Uint8Array | Buffer | string) => any;
export declare const ensureWriterRaw: <T = any>(writer?: T) => T;
export type WireField = { field: number; wireType: number; value: number | Uint8Array };
export declare function readFields(buf: Uint8Array | Buffer): Generator<WireField>;
