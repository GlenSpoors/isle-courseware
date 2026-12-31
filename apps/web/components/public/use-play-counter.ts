"use client";

import { DATE_LOCALE } from "@courselit/utils";
import { useEffect, useRef, useState } from "react";
import type { Plays } from "@/lib/track-plays";

/** Heard this long (or half of a shorter track), it is a play. */
export const HEARD_SECONDS = 30;

/** For an <audio>: says once each time the track has really been listened to (jumping ahead does not count as listening). */
export function usePlayCounter(backend: string, lessonId: string | undefined, off = false) {
    const heard = useRef({ seconds: 0, at: 0, told: false });
    useEffect(() => {
        heard.current = { seconds: 0, at: 0, told: false };
    }, [lessonId]);

    const onTimeUpdate = (el: HTMLAudioElement) => {
        const h = heard.current;
        const step = el.currentTime - h.at;
        h.at = el.currentTime;
        // Back at the start after a play: the next one counts too.
        if (h.told && el.currentTime < 1) heard.current = { seconds: 0, at: el.currentTime, told: false };
        if (step > 0 && step < 3) h.seconds += step;
        const need = Math.min(HEARD_SECONDS, el.duration ? el.duration / 2 : HEARD_SECONDS);
        if (off || !lessonId || h.told || h.seconds < need) return;
        h.told = true;
        fetch(`${backend}/api/plays`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lessonId }),
            keepalive: true,
        }).catch(() => undefined);
    };
    return onTimeUpdate;
}

/** The product's plays, for the person who made it and the site's managers; null for everyone else. */
export function usePlays(backend: string, courseId: string | undefined, ask = true) {
    const [plays, setPlays] = useState<Plays | null>(null);
    useEffect(() => {
        setPlays(null);
        if (!courseId || !ask) return;
        let gone = false;
        fetch(`${backend}/api/plays?courseId=${encodeURIComponent(courseId)}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((p) => !gone && setPlays(p))
            .catch(() => undefined);
        return () => {
            gone = true;
        };
    }, [backend, courseId, ask]);
    return plays;
}

export const playsWords = (n: number) => `${n.toLocaleString(DATE_LOCALE)} play${n === 1 ? "" : "s"}`;
