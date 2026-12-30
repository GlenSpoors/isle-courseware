import mongoose, { Model } from "mongoose";

/** How uploaded WAV files are turned into MP3s (lib/audio-settings.ts; set on the dashboard's Files page). */
export interface AudioSetting {
    domain: mongoose.Types.ObjectId;
    // Turn WAV uploads into MP3s. On unless the owner switches it off.
    convertWav: boolean;
    // "320" | "256" | "192" | "160" | "128" (kbps, constant) or "v0" | "v2" (variable).
    quality: string;
    // "keep" or "44100" | "48000".
    sampleRate: string;
}

const AudioSettingSchema = new mongoose.Schema<AudioSetting>(
    {
        domain: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            unique: true,
        },
        convertWav: { type: Boolean, default: true },
        quality: { type: String, default: "320" },
        sampleRate: { type: String, default: "keep" },
    },
    { timestamps: true },
);

export default (mongoose.models.AudioSetting as
    | Model<AudioSetting>
    | undefined) ||
    mongoose.model<AudioSetting>("AudioSetting", AudioSettingSchema);
