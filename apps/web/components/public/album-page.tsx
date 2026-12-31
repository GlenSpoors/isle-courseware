"use client";

import { DATE_LOCALE, productPath } from "@courselit/utils";
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import NextLink from "next/link";
import { Download, FileText } from "lucide-react";
import AlbumPlayer from "@components/public/album-player";
import { playsWords, usePlayCounter, usePlays } from "@components/public/use-play-counter";
import { FetchBuilder } from "@courselit/utils";
import { AddressContext } from "@components/contexts";
import LessonEmbedViewer from "@components/public/lesson-viewer/embed-viewer";
import Transcript from "@components/public/lesson-viewer/transcript";
import { appendCourseViewerSessionParamsToHref } from "@/lib/course-viewer-session-params";
import { lookPicture, type ProductLook } from "@/lib/product-look";
import type { CourseFrontend } from "@/app/(with-contexts)/course/[slug]/[id]/helpers";

interface TrackDetails {
    lessonId: string;
    title: string;
    type: string;
    content?: { value?: string };
    media?: { file?: string; originalFileName?: string };
    downloadable?: boolean;
    transcript?: string;
}

const TRACK_TYPES = ["AUDIO", "EMBED"];

/**
 * An album on one page: a single player with all the tracks, the lyrics of the
 * track that is playing, and the "About this album" panel, so it can be read while
 * listening. Other items (booklet, pictures…) are listed under Extras.
 */
export default function AlbumPage({
    product,
    preview,
    viewerSessionParams,
}: {
    product: CourseFrontend;
    preview: boolean;
    viewerSessionParams?: Parameters<typeof appendCourseViewerSessionParamsToHref>[1];
}) {
    const address = useContext(AddressContext);
    const items = useMemo(
        () => product.groups.flatMap((group) => group.lessons) as any[],
        [product],
    );
    const tracks = items.filter((item) => TRACK_TYPES.includes(String(item.type)));
    const extras = items.filter((item) => !TRACK_TYPES.includes(String(item.type)));

    const [current, setCurrent] = useState(0);
    const [detail, setDetail] = useState<TrackDetails | null>(null);
    const [error, setError] = useState("");
    // Set once the listener has chosen or finished a track: the next one then starts by itself.
    const keepPlaying = useRef(false);

    const load = useCallback(
        async (lessonId: string) => {
            setError("");
            try {
                const response = await new FetchBuilder()
                    .setUrl(`${address.backend}/api/graph`)
                    .setPayload({
                        query: `query ($productId: String!, $lessonId: String!, $preview: Boolean) {
                            lesson: getLessonDetails(id: $lessonId, courseId: $productId, preview: $preview) {
                                lessonId title type content downloadable transcript
                                media { file originalFileName }
                            }
                        }`,
                        variables: {
                            productId: product.courseId,
                            lessonId,
                            preview,
                        },
                    })
                    .setIsGraphQLEndpoint(true)
                    .build()
                    .exec();
                setDetail(response.lesson);
            } catch (err: any) {
                setDetail(null);
                setError(err.message);
            }
        },
        [address.backend, product.courseId, preview],
    );

    const track = tracks[current];
    useEffect(() => {
        if (track) void load(track.lessonId);
    }, [track?.lessonId, load]);

    const choose = (index: number, play = true) => {
        keepPlaying.current = play;
        setCurrent(index);
    };

    const isAudio = detail?.type === "AUDIO";
    const onHeard = usePlayCounter(address.backend, isAudio ? detail?.lessonId : undefined, preview);
    const plays = usePlays(address.backend, product.courseId);
    const albumDownload = Boolean((product.details as any)?.allowAlbumDownload);

    const look = (product.details as any)?.look as ProductLook | undefined;
    const left = lookPicture(look, "left"), right = lookPicture(look, "right");
    const pictures: { mediaId: string; file?: string; title?: string; alt?: string }[] =
        look?.showPictures === false ? [] : ((product.details as any)?.photos?.items ?? []).filter((p: any) => p.file && p.kind !== "video");

    return (
        <div className="mx-auto w-full max-w-4xl pb-10">
            <div className="space-y-4" data-testid="album-player">
                <header className="flex items-center justify-center gap-4 py-4 sm:py-8" data-testid="album-title">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {left && <img src={left.file} alt="" className="h-24 w-auto max-w-[22%] object-contain sm:h-44" />}
                    <h1 className="isle-title min-w-0 flex-1 break-words text-center text-4xl font-semibold sm:text-6xl">
                        {product.title}
                    </h1>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {right && <img src={right.file} alt="" className="h-24 w-auto max-w-[22%] object-contain sm:h-44" />}
                </header>

                {tracks.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                        There are no tracks yet.
                    </p>
                ) : (
                    <>
                        <AlbumPlayer
                            title={product.title}
                            artist={(product.details as any)?.by}
                            year={(product.details as any)?.year}
                            cover={product.featuredImage?.file}
                            tracks={tracks.map((t) => ({ id: t.lessonId, title: t.title }))}
                            current={current}
                            onSelect={choose}
                            audioSrc={isAudio ? detail?.media?.file : undefined}
                            audioId={detail?.lessonId}
                            autoPlay={keepPlaying.current}
                            downloadable={detail?.downloadable}
                            error={error}
                            onHeard={onHeard}
                            plays={plays?.tracks}
                            embed={
                                detail?.type === "EMBED" && detail.content?.value ? (
                                    <LessonEmbedViewer content={{ value: detail.content.value }} />
                                ) : undefined
                            }
                        />
                        {plays && (
                            <p className="text-sm text-muted-foreground" data-testid="album-plays">
                                {playsWords(plays.all)} in all, {plays.month.toLocaleString(DATE_LOCALE)} in the last 30 days. Visitors and members do not see this.
                            </p>
                        )}
                        {detail?.downloadable && detail.media?.file && (
                            <a
                                href={detail.media.file}
                                download={detail.media.originalFileName || true}
                                className="inline-flex items-center gap-2 rounded-md border border-black bg-white px-3 py-1.5 text-sm text-black hover:bg-neutral-200"
                                data-testid="track-download"
                            >
                                <Download className="h-4 w-4" />
                                Download this track
                            </a>
                        )}

                        {albumDownload && (
                            <a
                                href={`/api/album-download/${product.courseId}${preview ? "?preview=true" : ""}`}
                                className="inline-flex items-center gap-2 rounded-md border border-black bg-white px-3 py-1.5 text-sm text-black hover:bg-neutral-200"
                                data-testid="album-download"
                            >
                                <Download className="h-4 w-4" />
                                Download the whole album (a folder named {product.title})
                            </a>
                        )}

                        {detail?.transcript ? (
                            <Transcript
                                key={detail.lessonId}
                                text={detail.transcript}
                                mediaSelector="audio"
                                label="Lyrics"
                            />
                        ) : null}
                    </>
                )}

                {pictures.length > 0 && (
                    <section
                        aria-label="Album pictures"
                        className={`grid items-center gap-1 pt-6 ${pictures.length > 1 ? "sm:grid-cols-2" : ""}`}
                        data-testid="album-pictures"
                    >
                        {pictures.map((picture) => (
                            <a key={picture.mediaId} href={picture.file} target="_blank" rel="noopener noreferrer" className="block">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={picture.file} alt={picture.alt || picture.title || `${product.title}: album picture`} className="w-full rounded-sm" />
                            </a>
                        ))}
                    </section>
                )}

                {extras.length > 0 && (
                    <section className="space-y-1">
                        <h2 className="text-base font-semibold">Extras</h2>
                        <ul className="divide-y rounded-lg border">
                            {extras.map((item) => (
                                <li key={item.lessonId}>
                                    <NextLink
                                        href={appendCourseViewerSessionParamsToHref(
                                            productPath(product as any, item.lessonId),
                                            viewerSessionParams,
                                        )}
                                        className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-foreground/10"
                                    >
                                        <FileText className="h-4 w-4 shrink-0" />
                                        {item.title}
                                    </NextLink>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>

        </div>
    );
}
