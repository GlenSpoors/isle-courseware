/** Small CSV reader/writer (quotes, commas and line breaks inside cells). */

export function toCsv(rows: (string | number | null | undefined)[][]): string {
    const cell = (value: string | number | null | undefined) =>
        `"${String(value ?? "").replace(/"/g, '""')}"`;
    return rows.map((row) => row.map(cell).join(",")).join("\r\n");
}

export function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = "";
    let quoted = false;
    const input = text.replace(/^﻿/, "");
    for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (quoted) {
            if (ch === '"') {
                if (input[i + 1] === '"') {
                    cell += '"';
                    i++;
                } else {
                    quoted = false;
                }
            } else {
                cell += ch;
            }
        } else if (ch === '"') {
            quoted = true;
        } else if (ch === ",") {
            row.push(cell);
            cell = "";
        } else if (ch === "\n" || ch === "\r") {
            if (ch === "\r" && input[i + 1] === "\n") i++;
            row.push(cell);
            cell = "";
            if (row.some((c) => c !== "")) rows.push(row);
            row = [];
        } else {
            cell += ch;
        }
    }
    row.push(cell);
    if (row.some((c) => c !== "")) rows.push(row);
    return rows;
}

export function download(name: string, text: string) {
    const url = URL.createObjectURL(
        new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
}
