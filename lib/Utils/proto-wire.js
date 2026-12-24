/* Distribución mantenida de Kage-Baileys por xrljosedv. Los avisos y licencias originales se conservan en LICENSE y NOTICE.md. */
import { Boom } from '@hapi/boom';
import $protobuf from 'protobufjs/minimal.js';
import { ensureWriterRaw } from '../../WAProto/merge-runtime.js';

export const encodeVarint = (value) => {
    if (!Number.isFinite(value)) {
        throw new Boom(`No se puede codificar ${value} como varint protobuf`, { statusCode: 400 });
    }
    const bytes = [];
    let v = Math.max(0, Math.floor(value));
    while (v > 0x7f) {
        bytes.push((v % 0x80) | 0x80);
        v = Math.floor(v / 0x80);
    }
    bytes.push(v);
    return Buffer.from(bytes);
};

export const bytesField = (field, data) => {
    const buf = data instanceof Uint8Array ? data : Buffer.from(data);
    return Buffer.concat([encodeVarint((field << 3) | 2), encodeVarint(buf.length), buf]);
};

export const stringField = (field, value) => bytesField(field, Buffer.from(String(value), 'utf8'));

export const varintField = (field, value) => Buffer.concat([encodeVarint(field << 3), encodeVarint(value)]);

export const writeRawField = (writer, rawBytes) => {
    const w = ensureWriterRaw(writer || $protobuf.Writer.create());
    return w.raw(rawBytes);
};

export function* readFields(buf) {
    const data = buf instanceof Uint8Array ? buf : Buffer.from(buf);
    let pos = 0;
    const readVarint = () => {
        let result = 0;
        let shift = 0;
        for (;;) {
            if (pos >= data.length) {
                throw new Boom('varint truncado en datos protobuf', { statusCode: 400 });
            }
            const byte = data[pos++];
            result += (byte & 0x7f) * 2 ** shift;
            if (!(byte & 0x80)) {
                return result;
            }
            shift += 7;
            if (shift > 63) {
                throw new Boom('varint inválido en datos protobuf', { statusCode: 400 });
            }
        }
    };
    const skip = (length) => {
        if (pos + length > data.length) {
            throw new Boom('campo truncado en datos protobuf', { statusCode: 400 });
        }
        pos += length;
    };
    while (pos < data.length) {
        const key = readVarint();
        const field = Math.floor(key / 8);
        const wireType = key & 7;
        switch (wireType) {
            case 0:
                yield { field, wireType, value: readVarint() };
                break;
            case 1:
                skip(8);
                break;
            case 2: {
                const length = readVarint();
                if (pos + length > data.length) {
                    throw new Boom('campo truncado en datos protobuf', { statusCode: 400 });
                }
                yield { field, wireType, value: data.subarray(pos, pos + length) };
                pos += length;
                break;
            }
            case 5:
                skip(4);
                break;
            default:
                throw new Boom(`tipo wire no soportado ${wireType} en datos protobuf`, { statusCode: 400 });
        }
    }
}

export { ensureWriterRaw };
