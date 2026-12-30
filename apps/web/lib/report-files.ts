/** Proof files for reports (app/api/reports): what a file is, from its first bytes, never from its name or what the browser says. */
export const MAX_REPORT_FILES = 6;
export const MAX_REPORT_BYTES = 5 * 1024 * 1024;

export function proofKind(buf: Uint8Array): string | null {
    const s = (a: number, b: number) => String.fromCharCode(...Array.from(buf.subarray(a, b)));
    if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
    if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => buf[i] === v)) return "image/png";
    if (s(0, 4) === "RIFF" && s(8, 12) === "WEBP") return "image/webp";
    if (s(0, 5) === "%PDF-") return "application/pdf";
    return null;
}
