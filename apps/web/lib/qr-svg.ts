// A QR code as SVG (byte mode, error correction level M, versions 1–10: up to about 210 characters), for setting up an
// authenticator app. No dependency. Runs in the browser.

// [error correction codewords per block, [blocks, data codewords], [blocks, data codewords]] for level M, versions 1–10.
const M_BLOCKS: any[] = [null, [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]], [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]];
const ALIGN: number[][] = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
    let x = 1;
    for (let i = 0; i < 255; i++) {
        EXP[i] = x;
        LOG[x] = i;
        x <<= 1;
        if (x & 256) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function rsRemainder(data: number[], n: number): number[] {
    let g = [1];
    for (let i = 0; i < n; i++) {
        const next = new Array(g.length + 1).fill(0);
        for (let j = 0; j < g.length; j++) {
            next[j] ^= g[j];
            next[j + 1] ^= mul(g[j], EXP[i]);
        }
        g = next;
    }
    const r: number[] = new Array(n).fill(0);
    for (const b of data) {
        const f = b ^ (r.shift() as number);
        r.push(0);
        for (let j = 0; j < n; j++) r[j] ^= mul(g[j + 1], f);
    }
    return r;
}

export function qrSvg(text: string, { scale = 4, quiet = 4 } = {}): string {
    const bytes = Array.from(new TextEncoder().encode(String(text)));
    let v = 1;
    let cap = 0;
    for (; v <= 10; v++) {
        const b = M_BLOCKS[v];
        cap = b.slice(1).reduce((s: number, [n, d]: number[]) => s + n * d, 0);
        if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= cap * 8) break;
    }
    if (v > 10) throw new Error("Too long for a QR code here.");
    const bits: number[] = [];
    const put = (val: number, n: number) => {
        for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    put(4, 4);
    put(bytes.length, v < 10 ? 8 : 16);
    for (const b of bytes) put(b, 8);
    put(0, Math.min(4, cap * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data: number[] = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
    for (let p = 0xec; data.length < cap; p ^= 0xec ^ 0x11) data.push(p);
    const spec = M_BLOCKS[v];
    const ec: number = spec[0];
    const blocks: number[][][] = [];
    let k = 0;
    for (const [n, d] of spec.slice(1)) {
        for (let i = 0; i < n; i++) {
            const blk = data.slice(k, k + d);
            k += d;
            blocks.push([blk, rsRemainder(blk, ec)]);
        }
    }
    const words: number[] = [];
    const maxD = Math.max(...blocks.map((b) => b[0].length));
    for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b[0].length) words.push(b[0][i]);
    for (let i = 0; i < ec; i++) for (const b of blocks) words.push(b[1][i]);
    const size = v * 4 + 17;
    const mod: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x: number, y: number, on: boolean) => {
        mod[y][x] = on;
        fn[y][x] = true;
    };
    for (let i = 0; i < size; i++) {
        set(6, i, i % 2 === 0);
        set(i, 6, i % 2 === 0);
    }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
        for (let dy = -4; dy <= 4; dy++) {
            for (let dx = -4; dx <= 4; dx++) {
                const x = cx + dx;
                const y = cy + dy;
                if (x >= 0 && x < size && y >= 0 && y < size) {
                    const d = Math.max(Math.abs(dx), Math.abs(dy));
                    set(x, y, d !== 2 && d !== 4);
                }
            }
        }
    }
    const al = ALIGN[v];
    for (const ay of al) {
        for (const ax of al) {
            if ((ax === 6 && ay === 6) || (ax === 6 && ay === al[al.length - 1]) || (ax === al[al.length - 1] && ay === 6)) continue;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
    }
    const format = (mask: number) => {
        const d = (0 << 3) | mask;
        let r = d;
        for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
        const b = ((d << 10) | r) ^ 0x5412;
        const bit = (i: number) => ((b >>> i) & 1) === 1;
        for (let i = 0; i <= 5; i++) set(8, i, bit(i));
        set(8, 7, bit(6));
        set(8, 8, bit(7));
        set(7, 8, bit(8));
        for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
        for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
        for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
        set(8, size - 8, true);
    };
    format(0);
    if (v >= 7) {
        let r = v;
        for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
        const b = (v << 12) | r;
        for (let i = 0; i < 18; i++) {
            const on = ((b >>> i) & 1) === 1;
            const a = size - 11 + (i % 3);
            const c = Math.floor(i / 3);
            set(a, c, on);
            set(c, a, on);
        }
    }
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let vert = 0; vert < size; vert++) {
            for (let j = 0; j < 2; j++) {
                const x = right - j;
                const up = ((right + 1) & 2) === 0;
                const y = up ? size - 1 - vert : vert;
                if (!fn[y][x] && i < words.length * 8) {
                    mod[y][x] = ((words[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
                    i++;
                }
            }
        }
    }
    const MASKS: ((x: number, y: number) => boolean)[] = [
        (x, y) => (x + y) % 2 === 0,
        (_x, y) => y % 2 === 0,
        (x) => x % 3 === 0,
        (x, y) => (x + y) % 3 === 0,
        (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
        (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
        (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
        (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    const apply = (m: number) => {
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[m](x, y)) mod[y][x] = !mod[y][x];
    };
    const penalty = () => {
        let p = 0;
        let dark = 0;
        for (let a = 0; a < size; a++) {
            for (const line of [(t: number) => mod[a][t], (t: number) => mod[t][a]]) {
                let run = 1;
                for (let t = 1; t < size; t++) {
                    if (line(t) === line(t - 1)) {
                        run++;
                        if (run === 5) p += 3;
                        else if (run > 5) p++;
                    } else run = 1;
                }
            }
        }
        for (let y = 0; y < size - 1; y++) {
            for (let x = 0; x < size - 1; x++) {
                const c = mod[y][x];
                if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3;
            }
        }
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (mod[y][x]) dark++;
        return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
    };
    let best = 0;
    let bestP = Infinity;
    for (let m = 0; m < 8; m++) {
        apply(m);
        format(m);
        const p = penalty();
        if (p < bestP) {
            bestP = p;
            best = m;
        }
        apply(m);
    }
    apply(best);
    format(best);
    let path = "";
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (mod[y][x]) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    const w = size + quiet * 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${w}" width="${w * scale}" height="${w * scale}" shape-rendering="crispEdges"><rect width="${w}" height="${w}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

/** The QR code as an address an <img> can show. */
export const qrDataUrl = (text: string) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qrSvg(text));
