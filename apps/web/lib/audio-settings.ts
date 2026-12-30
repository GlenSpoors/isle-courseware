import mongoose from "mongoose";
import AudioSettingModel from "@/models/AudioSetting";

/**
 * WAV uploads become MP3s : sound for listening is kept as MP3; a WAV meant for downloading is
 * uploaded inside a .zip, which is never converted. The owner picks the quality on the dashboard's Files page.
 */
export const QUALITIES: [string, string][] = [
    ["320", "320 kbps (highest, about 2.4 MB a minute)"],
    ["v0", "Variable, best (about 245 kbps)"],
    ["256", "256 kbps"],
    ["v2", "Variable, high (about 190 kbps)"],
    ["192", "192 kbps"],
    ["160", "160 kbps"],
    ["128", "128 kbps (smallest)"],
];
export const SAMPLE_RATES: [string, string][] = [
    ["keep", "As recorded (above 48 kHz becomes 48 or 44.1 kHz)"],
    ["44100", "44.1 kHz (CD)"],
    ["48000", "48 kHz"],
];

export interface AudioChoices {
    convertWav: boolean;
    quality: string;
    sampleRate: string;
}
export const DEFAULT_AUDIO: AudioChoices = { convertWav: true, quality: "320", sampleRate: "keep" };

const okQuality = (q: any) => QUALITIES.some(([v]) => v === q);
const okRate = (r: any) => SAMPLE_RATES.some(([v]) => v === r);

export async function getAudio(domain: mongoose.Types.ObjectId): Promise<AudioChoices> {
    const s: any = await AudioSettingModel.findOne({ domain }).lean();
    return {
        convertWav: s?.convertWav !== false,
        quality: okQuality(s?.quality) ? s.quality : DEFAULT_AUDIO.quality,
        sampleRate: okRate(s?.sampleRate) ? s.sampleRate : DEFAULT_AUDIO.sampleRate,
    };
}

export async function setAudio(domain: mongoose.Types.ObjectId, body: any): Promise<AudioChoices> {
    const next = {
        convertWav: body?.convertWav !== false,
        quality: okQuality(body?.quality) ? body.quality : DEFAULT_AUDIO.quality,
        sampleRate: okRate(body?.sampleRate) ? body.sampleRate : DEFAULT_AUDIO.sampleRate,
    };
    await AudioSettingModel.updateOne({ domain }, { $set: next }, { upsert: true });
    return next;
}

/** Is it a WAV file? RIFF/RF64/BW64 with WAVE, from its first 12 bytes. */
export function isWavHeader(b: Buffer): boolean {
    if (b.length < 12) return false;
    const head = b.subarray(0, 4).toString("latin1");
    return ["RIFF", "RF64", "BW64"].includes(head) && b.subarray(8, 12).toString("latin1") === "WAVE";
}

/** MP3 can only be 32, 44.1 or 48 kHz: higher rates go to the nearest family (88.2/176.4 → 44.1, the rest → 48). */
export function outputRate(choice: string, inputRate: number): number | null {
    if (choice === "44100" || choice === "48000") return Number(choice);
    if (!inputRate || [32000, 44100, 48000].includes(inputRate)) return null;
    if (inputRate > 48000) return inputRate % 44100 === 0 ? 44100 : 48000;
    return inputRate < 32000 ? null : 44100;
}

/** ffmpeg's arguments for one file. */
export function ffmpegArgs(input: string, output: string, c: AudioChoices, inputRate: number): string[] {
    const q = c.quality.startsWith("v") ? ["-q:a", c.quality.slice(1)] : ["-b:a", `${c.quality}k`];
    const rate = outputRate(c.sampleRate, inputRate);
    return [
        "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
        "-i", input, "-vn", "-map_metadata", "0",
        "-c:a", "libmp3lame", ...q,
        ...(rate ? ["-ar", String(rate)] : []),
        "-id3v2_version", "3", output,
    ];
}
