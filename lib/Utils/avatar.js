// Avatar default & helper foto profil (ditulis baru sesuai README; butuh `sharp`).
import { createHash } from 'crypto';
import { loadSharp } from './optional-media.js';

const PALETTE = ['#00A884', '#02A698', '#009DE2', '#007BFC', '#5E47DE', '#7F66FF', '#9333EA', '#C4532D', '#D42A66', '#EA0038', '#FA6533', '#FFB938', '#1DA75E', '#53BDEB', '#667781'];

export const colorParaId = (jid) => PALETTE[createHash('sha256').update(String(jid)).digest()[0] % PALETTE.length];

const esGrupo = (jid) => String(jid).endsWith('@g.us');

const persona = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="0" cy="-70" r="82"/><path d="M-150 160C-150 70-80 35 0 35S150 70 150 160Z"/></g>`;

export const generarAvatar = async (jid, grupo = esGrupo(jid)) => {
    const sharp = await loadSharp();
    const figura = grupo ? persona(330, 270, 0.7) + persona(205, 285, 0.85) : persona(256, 270, 1);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="${colorParaId(jid)}"/><g fill="#fff" fill-opacity="0.92">${figura}</g></svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
};

export const obtenerAvatarPorDefecto = (jid) => generarAvatar(jid);

export const obtenerFotoPerfil = async (sock, jid) => {
    try {
        const url = await sock.profilePictureUrl(jid, 'image');
        if (url)
            return url;
    }
    catch {
        // tanpa foto atau disembunyikan privasi
    }
    return generarAvatar(jid);
};

export const obtenerFotoPerfilBuffer = async (sock, jid) => {
    const foto = await obtenerFotoPerfil(sock, jid);
    if (Buffer.isBuffer(foto))
        return foto;
    const res = await fetch(foto);
    return res.ok ? Buffer.from(await res.arrayBuffer()) : generarAvatar(jid);
};

export const comoImagen = (foto) => (Buffer.isBuffer(foto) ? foto : { url: foto });
