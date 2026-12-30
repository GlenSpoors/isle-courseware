import React from "react";
import { SandboxedEmbed } from "@courselit/page-blocks";
import { extractVideoId } from "@courselit/utils";

const YouTubeEmbed = ({ content }: { content: string }) => {
    const videoId = extractVideoId(content, "youtube");

    return (
        <div className="aspect-video">
            <iframe
                className="w-full h-full rounded-lg"
                src={`https://www.youtube.com/embed/${videoId || ""}`}
                title="YouTube video player"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
            />
        </div>
    );
};

/**
 * Turns a pasted link to slides or a video into the address that can be framed.
 * Handles Google Slides (the normal or "published" link), Vimeo, Canva and Loom.
 * Returns null for anything else.
 */
export function embeddableUrl(value: string): string | null {
    const text = value.trim();
    if (!/^https?:\/\/\S+$/i.test(text)) {
        return null;
    }
    let url: URL;
    try {
        url = new URL(text);
    } catch {
        return null;
    }
    const host = url.hostname.replace(/^www\./, "");
    const path = url.pathname;

    if (host === "docs.google.com") {
        const published = path.match(/^\/presentation\/d\/e\/([\w-]+)/);
        if (published) {
            return `https://docs.google.com/presentation/d/e/${published[1]}/embed?start=false&loop=false&delayms=3000`;
        }
        const normal = path.match(/^\/presentation\/d\/([\w-]+)/);
        if (normal) {
            return `https://docs.google.com/presentation/d/${normal[1]}/embed?start=false&loop=false&delayms=3000`;
        }
    }
    if (host === "vimeo.com") {
        const id = path.match(/^\/(\d+)/);
        if (id) return `https://player.vimeo.com/video/${id[1]}`;
    }
    if (host === "player.vimeo.com") {
        return text;
    }
    if (host === "canva.com" || host.endsWith(".canva.com")) {
        if (/\/design\//.test(path)) {
            return `${url.origin}${path.replace(/\/(view|edit|watch)$/, "/view")}?embed`;
        }
    }
    if (host === "loom.com") {
        const id = path.match(/^\/(?:share|embed)\/([\w]+)/);
        if (id) return `https://www.loom.com/embed/${id[1]}`;
    }
    if (host === "view.officeapps.live.com" || host === "onedrive.live.com") {
        return text;
    }
    if (host === "soundcloud.com" || host === "on.soundcloud.com") {
        return `https://w.soundcloud.com/player/?url=${encodeURIComponent(text)}&color=%23000000&auto_play=false&hide_related=true&show_comments=false`;
    }
    if (host === "w.soundcloud.com" && path.startsWith("/player")) {
        return text;
    }
    if (host === "open.spotify.com") {
        const item = path.match(/^\/(?:embed\/)?(track|album|playlist|episode|show)\/([\w]+)/);
        if (item) return `https://open.spotify.com/embed/${item[1]}/${item[2]}`;
    }
    if (host === "bandcamp.com" && path.startsWith("/EmbeddedPlayer")) {
        return text;
    }
    if (host === "music.youtube.com" || host === "youtube.com" || host === "youtu.be") {
        const id = host === "youtu.be" ? path.slice(1) : url.searchParams.get("v");
        const list = url.searchParams.get("list");
        if (id) return `https://www.youtube.com/embed/${id}`;
        if (list) return `https://www.youtube.com/embed/videoseries?list=${list}`;
    }
    return null;
}

// Hosts whose own "embed" iframe code may be pasted and shown.
const EMBED_CODE_HOSTS = [
    "bandcamp.com",
    "w.soundcloud.com",
    "open.spotify.com",
    "www.youtube.com",
    "www.youtube-nocookie.com",
    "player.vimeo.com",
    "embed.music.apple.com",
    "www.mixcloud.com",
];

/**
 * A pasted <iframe ...> embed code from a music or video site, reduced to the
 * address and height to frame. Only known sites are accepted; anything else
 * returns null so it is never run as raw HTML.
 */
export function embedFromCode(value: string): { src: string; height?: number } | null {
    const match = value.match(/<iframe[^>]*\ssrc=["']([^"']+)["'][^>]*>/i);
    if (!match) return null;
    let url: URL;
    try {
        url = new URL(match[1].startsWith("//") ? `https:${match[1]}` : match[1]);
    } catch {
        return null;
    }
    if (url.protocol !== "https:" || !EMBED_CODE_HOSTS.includes(url.hostname)) {
        return null;
    }
    const tag = match[0];
    const height =
        Number(tag.match(/height=["']?(\d+)/i)?.[1]) ||
        Number(tag.match(/height:\s*(\d+)px/i)?.[1]) ||
        undefined;
    return { src: url.toString(), height };
}

/** How tall a framed music player should be (they are bars, not videos). */
export function frameHeight(src: string, given?: number): number | undefined {
    if (given) return given;
    if (src.includes("w.soundcloud.com")) return 166;
    if (src.includes("open.spotify.com/embed/track") || src.includes("open.spotify.com/embed/episode")) return 152;
    if (src.includes("open.spotify.com/embed")) return 352;
    if (src.includes("bandcamp.com/EmbeddedPlayer")) return 120;
    if (src.includes("mixcloud.com") || src.includes("music.apple.com")) return 180;
    return undefined;
}

interface LessonEmbedViewerProps {
    content: { value: string };
}

const LessonEmbedViewer = ({ content }: LessonEmbedViewerProps) => {
    const isYouTube = !!extractVideoId(content.value, "youtube");
    const hasScript = content.value.includes("<script");
    const fromCode = embedFromCode(content.value);
    const framed = isYouTube
        ? null
        : (fromCode?.src ?? embeddableUrl(content.value));
    const barHeight = framed ? frameHeight(framed, fromCode?.height) : undefined;
    const bareLink =
        !isYouTube && !framed && /^https?:\/\/\S+$/i.test(content.value.trim());

    return (
        <>
            {isYouTube ? (
                <YouTubeEmbed content={content.value} />
            ) : framed ? (
                <div
                    className={barHeight ? "" : "aspect-video"}
                    style={barHeight ? { height: barHeight } : undefined}
                    data-testid="embed-frame"
                >
                    <iframe
                        className="w-full h-full rounded-lg"
                        src={framed}
                        title="Embedded content"
                        allow="fullscreen; autoplay; clipboard-write; encrypted-media; picture-in-picture"
                        allowFullScreen
                    />
                </div>
            ) : bareLink ? (
                <p>
                    <a
                        href={content.value.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                    >
                        {content.value.trim()}
                    </a>
                </p>
            ) : hasScript || /<iframe/i.test(content.value) ? (
                <SandboxedEmbed content={content.value} />
            ) : (
                <div
                    dangerouslySetInnerHTML={{
                        __html: content.value,
                    }}
                ></div>
            )}
        </>
    );
};

export default LessonEmbedViewer;
