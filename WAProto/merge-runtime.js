/* Distribución mantenida de Kage-Baileys por xrljosedv. Los avisos y licencias originales se conservan en LICENSE y NOTICE.md. */
import $protobuf from 'protobufjs/minimal.js';

function writeRawBytes(val, buf, pos) {
    buf.set(val, pos);
}

export function ensureWriterRaw(writer) {
    const apply = (protoObj) => {
        if (protoObj && typeof protoObj.raw !== 'function') {
            protoObj.raw = function raw(value) {
                if (value == null) return this;
                const bytes = value instanceof Uint8Array
                    ? value
                    : (typeof value === 'string' ? Buffer.from(value, 'base64') : Buffer.from(value));
                if (!bytes.length) return this;
                return this._push(writeRawBytes, bytes.length, bytes);
            };
        }
    };
    apply($protobuf.Writer?.prototype);
    apply($protobuf.BufferWriter?.prototype);
    if (writer && typeof writer.raw !== 'function') {
        writer.raw = function raw(value) {
            if (value == null) return this;
            const bytes = value instanceof Uint8Array
                ? value
                : (typeof value === 'string' ? Buffer.from(value, 'base64') : Buffer.from(value));
            if (!bytes.length) return this;
            if (typeof this._push === 'function') {
                return this._push(writeRawBytes, bytes.length, bytes);
            }
            return this;
        };
    }
    return writer;
}

ensureWriterRaw();

export function appendRawFields(writer, rawBytes) {
    const w = ensureWriterRaw(writer || $protobuf.Writer.create());
    if (rawBytes && rawBytes.length) {
        w.raw(rawBytes);
    }
    return w;
}

export default { ensureWriterRaw, appendRawFields };
