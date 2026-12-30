/**
 * @jest-environment node
 */
jest.mock("@/models/AudioSetting", () => ({ __esModule: true, default: {} }));
import { ffmpegArgs, isWavHeader, outputRate } from "../audio-settings";

describe("WAV uploads become MP3s", () => {
    it("knows a WAV from its first bytes", () => {
        expect(isWavHeader(Buffer.from("RIFF\x10\x00\x00\x00WAVEfmt ", "latin1"))).toBe(true);
        expect(isWavHeader(Buffer.from("RF64\xff\xff\xff\xffWAVEds64", "latin1"))).toBe(true);
        expect(isWavHeader(Buffer.from("RIFF\x10\x00\x00\x00AVI LIST", "latin1"))).toBe(false);
        expect(isWavHeader(Buffer.from("ID3\x04\x00\x00\x00\x00\x00\x00\x00\x00", "latin1"))).toBe(false);
        expect(isWavHeader(Buffer.from("RIFF", "latin1"))).toBe(false);
    });

    it("keeps rates MP3 can hold and moves higher ones to their family", () => {
        expect(outputRate("keep", 44100)).toBeNull();
        expect(outputRate("keep", 48000)).toBeNull();
        expect(outputRate("keep", 96000)).toBe(48000);
        expect(outputRate("keep", 88200)).toBe(44100);
        expect(outputRate("keep", 192000)).toBe(48000);
        expect(outputRate("keep", 22050)).toBeNull();
        expect(outputRate("44100", 96000)).toBe(44100);
        expect(outputRate("48000", 44100)).toBe(48000);
    });

    it("asks ffmpeg for the chosen quality", () => {
        const cbr = ffmpegArgs("in.wav", "out.mp3", { convertWav: true, quality: "320", sampleRate: "keep" }, 44100);
        expect(cbr).toEqual(expect.arrayContaining(["libmp3lame", "-b:a", "320k"]));
        expect(cbr).not.toContain("-ar");
        expect(cbr[cbr.length - 1]).toBe("out.mp3");
        const vbr = ffmpegArgs("in.wav", "out.mp3", { convertWav: true, quality: "v0", sampleRate: "keep" }, 96000);
        expect(vbr).toEqual(expect.arrayContaining(["-q:a", "0", "-ar", "48000"]));
    });
});
