import { DATE_LOCALE, productPath } from "@courselit/utils";
import React, { useContext, useEffect, useState } from "react";
import { FetchBuilder } from "@courselit/utils";
import {
    LESSON_TYPE_VIDEO,
    LESSON_TYPE_AUDIO,
    LESSON_TYPE_PDF,
    LESSON_TYPE_FILE,
    LESSON_TYPE_TEXT,
    LESSON_TYPE_EMBED,
    LESSON_TYPE_QUIZ,
    LESSON_TYPE_SCORM,
} from "@/ui-config/constants";
import {
    COURSE_PROGRESS_FINISH,
    COURSE_PROGRESS_INTRO,
    COURSE_PROGRESS_NEXT,
    COURSE_PROGRESS_PREV,
    COURSE_PROGRESS_MARK_COMPLETED,
    COURSE_PROGRESS_COMPLETED,
    ENROLL_BUTTON_TEXT,
    FREE_BUTTON_TEXT,
    TOAST_TITLE_ERROR,
    NOT_ENROLLED_HEADER,
} from "@/ui-config/strings";
import { Link, Skeleton, useToast } from "@courselit/components-library";
import { TextRenderer } from "@courselit/page-blocks";
import {
    Constants,
    TextEditorContent,
    type Address,
    type Lesson,
    type LessonStyle,
    type Profile,
    type Quiz,
} from "@courselit/common-models";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowDownward } from "@courselit/icons";
import {
    isEnrolled,
    isLessonCompleted,
    isUnitCompleted,
} from "../../../ui-lib/utils";
import LessonEmbedViewer from "./embed-viewer";
import QuizViewer from "./quiz-viewer";
import ScormViewer from "./scorm-viewer";
import CarouselViewer from "./carousel-viewer";
import SoftwareViewer from "./software-viewer";
import LiveViewer from "./live-viewer";
import EpubReader from "./epub-reader";
import { isMedia, kindOf } from "@/lib/product-kinds";
import ActivityViewer from "./activity-viewer";
import Transcript from "./transcript";
import { playsWords, usePlayCounter, usePlays } from "@components/public/use-play-counter";
import { isFreeProduct } from "@/lib/free-product";
import { getUserProfile } from "@/app/(with-contexts)/helpers";
import WidgetErrorBoundary from "../base-layout/template/widget-error-boundary";
import {
    Button,
    Header1,
    Header2,
    Text1,
} from "@courselit/page-primitives";
import { ThemeContext } from "@components/contexts";
import NextLink from "next/link";
import { BookOpen, Check } from "lucide-react";
import {
    lessonColumnStyle,
    lessonTextAttributes,
} from "@ui-lib/lesson-style";
import {
    appendCourseViewerSessionParamsToHref,
    setHrefQueryParam,
    getCourseViewerSessionParams,
    getCourseViewerReturnPath,
} from "@/lib/course-viewer-session-params";

interface CaptionProps {
    text: string;
}

const Caption = (props: CaptionProps) => {
    if (!props.text) {
        return null;
    }

    return (
        <div className="flex justify-center">
            <p className="text-sm text-muted-foreground">{props.text}</p>
        </div>
    );
};

interface LessonViewerProps {
    slug: string;
    lessonId: string;
    productId: string;
    profile?: Partial<Profile> | null;
    setProfile: (profile: Profile) => void;
    address: Address;
    path?: string;
    // True when shown as one part inside a unit's page.
    embedded?: boolean;
}

export const LessonViewer = ({
    slug,
    lessonId,
    profile,
    setProfile,
    address,
    productId,
    path = "/course",
    embedded = false,
}: LessonViewerProps) => {
    const [lesson, setLesson] = useState<Lesson>();
    const [courseTitle, setCourseTitle] = useState<string>("");
    const [courseStyle, setCourseStyle] = useState<LessonStyle | null>(null);
    const [isPreview, setIsPreview] = useState(false);
    // Albums, books, software and the like are not courses: nothing to complete.
    const [isMediaKind, setIsMediaKind] = useState(false);
    // The product's cover picture, shown above an album's player.
    const [cover, setCover] = useState("");
    const [productKind, setProductKind] = useState("");
    const router = useRouter();
    const [error, setError] = useState();
    const searchParams = useSearchParams();
    const viewerSessionParams = getCourseViewerSessionParams(searchParams);
    // Set when a track ended and the next one was opened for you.
    const autoplay = searchParams?.get("autoplay") === "1";
    const [loading, setLoading] = useState(false);
    const exitPath = getCourseViewerReturnPath(viewerSessionParams.returnTo);
    const isAudio = String(lesson?.type).toLowerCase() === LESSON_TYPE_AUDIO.toLowerCase();
    const onHeard = usePlayCounter(address.backend, isAudio ? lesson?.lessonId : undefined, isPreview);
    const plays = usePlays(address.backend, lesson?.courseId, isAudio);
    const { toast } = useToast();
    const { theme } = useContext(ThemeContext);
    const viewerProfile = profile?.userId ? (profile as Profile) : undefined;
    const isViewerEnrolled = Boolean(
        lesson && viewerProfile && isEnrolled(lesson.courseId, viewerProfile),
    );

    const isUnit = lesson?.type === Constants.LessonType.UNIT.toUpperCase();
    // An activity is completed by handing it in, not with the button.
    const isActivity =
        lesson?.type === Constants.LessonType.ACTIVITY.toUpperCase();
    const unitParts: string[] = isUnit
        ? ((lesson?.content as unknown as { parts?: string[] })?.parts ?? [])
        : [];
    const completedUnitParts = viewerProfile
        ? unitParts.filter((partId) =>
              isUnitCompleted({
                  courseId: productId,
                  parts: [partId],
                  profile: viewerProfile,
              }),
          ).length
        : 0;

    const isCompleted =
        lesson && viewerProfile?.purchases
            ? isLessonCompleted({
                  courseId: lesson.courseId,
                  lessonId: lesson.lessonId,
                  profile: viewerProfile,
              })
            : false;

    // Someone who does not have it yet: a free product's button says so.
    const [free, setFree] = useState(false);
    useEffect(() => {
        if (String(error ?? "") !== "You do not have this yet") return;
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query: `query ($id: String!) { p: getCourse(id: $id) { defaultPaymentPlan paymentPlans { planId type oneTimeAmount emiAmount subscriptionMonthlyAmount subscriptionYearlyAmount } } }`,
                variables: { id: productId },
            })
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((response: any) => setFree(!!response?.p && isFreeProduct(response.p)))
            .catch(() => undefined);
    }, [error, productId, address.backend]);

    useEffect(() => {
        setError(undefined);
        setLesson(undefined);
        if (lessonId) {
            loadLesson(lessonId);
        }
    }, [lessonId, viewerSessionParams.preview]);

    const loadLesson = async (id: string) => {
        const query = `
            query ($productId: String!, $lessonId: String!, $preview: Boolean) {
                course: getCourse(id: $productId, preview: $preview) {
                    title
                    isPreview
                    lessonStyle
                    kind
                    type
                    featuredImage { file }
                }
                lesson: getLessonDetails(id: $lessonId, courseId: $productId, preview: $preview) {
                    lessonId,
                    title,
                    downloadable,
                    type,
                    content,
                    media {
                    file,
                    caption,
                    originalFileName
                    },
                    requiresEnrollment,
                    courseId,
                    prevLesson,
                    nextLesson,
                    style,
                    activity,
                    transcript,
                    notReady
                }
            }
        `;

        const fetch = new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query,
                variables: {
                    productId,
                    lessonId: id,
                    preview: viewerSessionParams.preview,
                },
            })
            .setIsGraphQLEndpoint(true)
            .build();

        try {
            setLoading(true);
            const response = await fetch.exec();

            if (response.course) {
                setCourseTitle(response.course.title || "");
                setIsPreview(Boolean(response.course.isPreview));
                setCourseStyle(response.course.lessonStyle ?? null);
                setIsMediaKind(isMedia(response.course));
                setCover(response.course.featuredImage?.file ?? "");
                setProductKind(kindOf(response.course));
            }
            if (response.lesson) {
                setLesson(response.lesson);
            }
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const markAsCompleted = async () => {
        if (!lesson) return;
        const query = `
        mutation {
            result: markLessonCompleted(id: "${lesson.lessonId}")
        }
        `;
        const fetch = new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload(query)
            .setIsGraphQLEndpoint(true)
            .build();

        try {
            setLoading(true);
            const response = await fetch.exec();

            if (response.result) {
                await updateUserProfile();
            }
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setLoading(false);
        }
    };

    async function updateUserProfile() {
        try {
            setLoading(true);
            const profile = await getUserProfile(address.backend);
            if (profile) {
                setProfile(profile);
            }
        } catch (err) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="text-foreground">
            <article
                style={
                    embedded
                        ? undefined
                        : lessonColumnStyle(lesson?.style ?? courseStyle)
                }
                {...(embedded
                    ? {}
                    : lessonTextAttributes(lesson?.style ?? courseStyle))}
                className={
                    embedded
                        ? "flex flex-col mt-10 pt-6 border-t"
                        : "flex flex-col pb-[100px] lg:max-w-[40rem] xl:max-w-[48rem] mx-auto w-full px-4 pt-4"
                }
            >
                {!lesson && !error && (
                    <div className="flex flex-col">
                        <Skeleton className="h-12 w-full mb-8" />
                        <Skeleton className="h-4 w-full mb-2" />
                        <Skeleton className="h-4 w-full mb-2" />
                        <Skeleton className="h-4 w-full mb-2" />
                        <Skeleton className="h-4 w-full mb-2" />
                        <Skeleton className="h-4 w-8 mb-2" />
                    </div>
                )}
                {error && (
                    <div className="flex flex-col ">
                        <header className="mb-8">
                            <Header1 theme={theme.theme}>
                                {NOT_ENROLLED_HEADER}
                            </Header1>
                        </header>
                        <Text1 theme={theme.theme} className="mb-4">
                            {error}.
                        </Text1>
                        {error === "You do not have this yet" && (
                            <Link
                                href={`/checkout?type=${Constants.MembershipEntityType.COURSE}&id=${productId}`}
                            >
                                <Button theme={theme.theme}>
                                    {free ? FREE_BUTTON_TEXT : ENROLL_BUTTON_TEXT}
                                </Button>
                            </Link>
                        )}
                    </div>
                )}
                {lesson && !error && (
                    <>
                        {isUnit && lesson.media?.file && (
                            <img
                                src={lesson.media.file as string}
                                alt={lesson.media.caption ?? ""}
                                data-testid="session-banner"
                                className="mb-6 w-full rounded-md object-cover"
                                style={{
                                    height:
                                        (
                                            lesson.content as unknown as {
                                                header?: {
                                                    bannerHeight?: number;
                                                };
                                            }
                                        )?.header?.bannerHeight ?? 240,
                                }}
                            />
                        )}
                        <header className="mb-8 flex flex-col gap-1">
                            {courseTitle && !embedded && (
                                <NextLink
                                    href={appendCourseViewerSessionParamsToHref(
                                        productPath({ kind: productKind, slug, courseId: productId }),
                                        viewerSessionParams,
                                    )}
                                    className="flex items-center gap-2 text-sm text-muted-foreground font-semibold hover:text-foreground transition-colors w-fit mb-1"
                                >
                                    <BookOpen className="h-4 w-4 shrink-0" />
                                    <span>{courseTitle}</span>
                                </NextLink>
                            )}
                            {embedded ? (
                                <Header2 theme={theme.theme}>
                                    {lesson.title}
                                </Header2>
                            ) : (
                                <Header1 theme={theme.theme} className="isle-title">
                                    {lesson.title}
                                </Header1>
                            )}
                        </header>
                        {isUnit && (
                            <div className="flex flex-col">
                                {(
                                    lesson.content as unknown as {
                                        header?: { subtitle?: string };
                                    }
                                )?.header?.subtitle && (
                                    <Text1
                                        theme={theme.theme}
                                        className="mb-4 text-lg"
                                    >
                                        {
                                            (
                                                lesson.content as unknown as {
                                                    header: {
                                                        subtitle: string;
                                                    };
                                                }
                                            ).header.subtitle
                                        }
                                    </Text1>
                                )}
                                {isViewerEnrolled && !isPreview && (
                                    <Text1
                                        theme={theme.theme}
                                        className="mb-2"
                                    >
                                        {`${completedUnitParts} of ${unitParts.length} parts completed`}
                                    </Text1>
                                )}
                                {unitParts.map((partId) => (
                                    <LessonViewer
                                        key={partId}
                                        embedded
                                        slug={slug}
                                        lessonId={partId}
                                        productId={productId}
                                        profile={profile}
                                        setProfile={setProfile}
                                        address={address}
                                        path={path}
                                    />
                                ))}
                            </div>
                        )}
                        {String.prototype.toUpperCase.call(
                            LESSON_TYPE_VIDEO,
                        ) === lesson.type && (
                            <div>
                                <video
                                    controls
                                    controlsList="nodownload"
                                    onContextMenu={(e) => e.preventDefault()}
                                    key={lesson.lessonId}
                                    className="w-full rounded mb-2"
                                >
                                    <source
                                        src={
                                            lesson.media &&
                                            (lesson.media.file as string)
                                        }
                                        type="video/mp4"
                                    />
                                    Your browser does not support the video tag.
                                </video>
                                <Caption
                                    text={
                                        lesson.media?.caption ??
                                        lesson.media?.originalFileName ??
                                        ""
                                    }
                                />
                                <Transcript
                                    text={lesson.transcript}
                                    mediaSelector="video"
                                />
                            </div>
                        )}
                        {String.prototype.toUpperCase.call(
                            LESSON_TYPE_AUDIO,
                        ) === lesson.type && (
                            <div>
                                {isMediaKind && cover && !embedded && (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                        src={cover}
                                        alt=""
                                        className="mb-4 max-h-72 w-auto max-w-full rounded-md object-contain"
                                    />
                                )}
                                <audio
                                    controls
                                    controlsList="nodownload"
                                    onContextMenu={(e) => e.preventDefault()}
                                    key={lesson.lessonId}
                                    autoPlay={autoplay}
                                    className="w-full"
                                    onTimeUpdate={(e) => onHeard(e.currentTarget)}
                                    onEnded={() => {
                                        // In an album, the next track follows by itself.
                                        if (
                                            isMediaKind &&
                                            !embedded &&
                                            lesson.nextLesson
                                        ) {
                                            router.push(
                                                setHrefQueryParam(
                                                    appendCourseViewerSessionParamsToHref(
                                                        `${path}/${slug}/${lesson.courseId}/${lesson.nextLesson}`,
                                                        viewerSessionParams,
                                                    ),
                                                    "autoplay",
                                                    "1",
                                                ),
                                            );
                                        }
                                    }}
                                >
                                    <source
                                        src={
                                            lesson.media &&
                                            (lesson.media.file as string)
                                        }
                                        type="audio/mpeg"
                                    />
                                    Your browser does not support the video tag.
                                </audio>
                                {plays && lesson.lessonId && (
                                    <p className="text-sm text-muted-foreground" data-testid="track-plays">
                                        {playsWords(plays.tracks[lesson.lessonId]?.all ?? 0)} in all,{" "}
                                        {(plays.tracks[lesson.lessonId]?.month ?? 0).toLocaleString(DATE_LOCALE)} in the last 30 days. Visitors and members do not see this.
                                    </p>
                                )}
                                <Caption
                                    text={
                                        lesson.media?.caption ??
                                        lesson.media?.originalFileName ??
                                        ""
                                    }
                                />
                                <Transcript
                                    text={lesson.transcript}
                                    mediaSelector="audio"
                                    label={
                                        productKind === "album"
                                            ? "Lyrics"
                                            : "Transcript"
                                    }
                                />
                            </div>
                        )}
                        {String.prototype.toUpperCase.call(LESSON_TYPE_PDF) ===
                            lesson.type && (
                            <div>
                                {/* A book is read as wide as the page allows (up to the site's page width, like the header),
                                    with the browser's own toolbar: thumbnails on/off, page controls, zoom. */}
                                <iframe
                                    frameBorder="0"
                                    width="100%"
                                    height="500"
                                    style={
                                        isMediaKind && !embedded
                                            ? {
                                                  height: "78vh",
                                                  width: "100%",
                                                  maxWidth: 940,
                                                  margin: "0 auto",
                                                  display: "block",
                                              }
                                            : undefined
                                    }
                                    title={lesson.title}
                                    src={`${
                                        lesson.media && lesson.media.file
                                    }#view=FitH`}
                                ></iframe>
                                {isMediaKind && !embedded && (
                                    <a
                                        href={lesson.media?.file as string}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="mt-2 inline-block text-sm underline"
                                    >
                                        Open full screen
                                    </a>
                                )}
                                <Caption
                                    text={
                                        lesson.media?.caption ??
                                        lesson.media?.originalFileName ??
                                        ""
                                    }
                                />
                            </div>
                        )}
                        {lesson.notReady && (
                            <div role="alert" className="my-4 rounded border border-foreground p-4" data-testid="lesson-not-ready">
                                <p>Your copy can&apos;t be made just now. Please try again in a few minutes.</p>
                                <button type="button" className="mt-2 rounded border border-black bg-white px-3 py-1 text-sm text-black dark:border-white dark:bg-black dark:text-white" onClick={() => void loadLesson(lesson.lessonId)}>
                                    Try again
                                </button>
                            </div>
                        )}
                        {String.prototype.toUpperCase.call(LESSON_TYPE_TEXT) ===
                            lesson.type &&
                            lesson.content && (
                                <WidgetErrorBoundary widgetName="text-editor">
                                    <div className="isle-richtext">
                                        <TextRenderer
                                            json={
                                                lesson.content as TextEditorContent
                                            }
                                            theme={theme.theme}
                                        />
                                    </div>
                                </WidgetErrorBoundary>
                            )}
                        {String.prototype.toUpperCase.call(
                            LESSON_TYPE_EMBED,
                        ) === lesson.type &&
                            lesson.content && (
                                <LessonEmbedViewer
                                    content={
                                        lesson.content as {
                                            value: string;
                                        }
                                    }
                                />
                            )}
                        {isActivity && (
                            <ActivityViewer
                                lessonId={lesson.lessonId}
                                courseId={lesson.courseId}
                                instructions={
                                    lesson.content as TextEditorContent
                                }
                                settings={lesson.activity}
                                address={address}
                                enrolled={isViewerEnrolled}
                                preview={isPreview}
                                theme={theme.theme}
                            />
                        )}
                        {lesson.type ===
                            Constants.LessonType.CAROUSEL.toUpperCase() && (
                            <CarouselViewer
                                content={lesson.content as any}
                            />
                        )}
                        {lesson.type ===
                            Constants.LessonType.LIVE.toUpperCase() && (
                            <LiveViewer
                                content={lesson.content as any}
                                title={lesson.title}
                                lessonId={lesson.lessonId}
                            />
                        )}
                        {lesson.type ===
                            Constants.LessonType.SOFTWARE.toUpperCase() && (
                            <SoftwareViewer content={lesson.content as any} />
                        )}
                        {String.prototype.toUpperCase.call(LESSON_TYPE_QUIZ) ===
                            lesson.type &&
                            lesson.content && (
                                <QuizViewer
                                    lessonId={lesson.lessonId}
                                    content={lesson.content as Quiz}
                                    address={address}
                                />
                            )}
                        {String.prototype.toUpperCase.call(LESSON_TYPE_FILE) ===
                            lesson.type &&
                            lesson.media?.file &&
                            /\.epub$/i.test(lesson.media.originalFileName ?? "") && (
                                <div className="space-y-3">
                                    <EpubReader
                                        lessonId={lesson.lessonId}
                                        title={lesson.title}
                                        preview={isPreview}
                                    />
                                    {lesson.downloadable && (
                                        <a
                                            href={lesson.media.file}
                                            download={lesson.media.originalFileName}
                                            className="inline-flex items-center gap-2 rounded-md border border-black bg-white px-3 py-1.5 text-sm text-black hover:bg-neutral-200"
                                        >
                                            Download the e-book
                                        </a>
                                    )}
                                </div>
                            )}
                        {String.prototype.toUpperCase.call(LESSON_TYPE_FILE) ===
                            lesson.type &&
                            lesson.media?.file &&
                            !/\.epub$/i.test(lesson.media.originalFileName ?? "") && (
                                <div>
                                    {/* A plain link to a marked copy: the app's own link would
                                        fetch it before it is asked for. */}
                                    {(() => {
                                        const file = lesson.media
                                            .file as string;
                                        const button = (
                                            <Button
                                                theme={theme.theme}
                                                className="flex gap-1 items-center"
                                            >
                                                <ArrowDownward />
                                                {lesson.media?.originalFileName}
                                            </Button>
                                        );
                                        return file.startsWith("/api/") ? (
                                            <a href={file}>{button}</a>
                                        ) : (
                                            <Link href={file}>{button}</Link>
                                        );
                                    })()}
                                </div>
                            )}
                        {String.prototype.toUpperCase.call(
                            LESSON_TYPE_SCORM,
                        ) === lesson.type &&
                            lesson.content && (
                                <ScormViewer
                                    lessonId={lesson.lessonId}
                                    launchUrl={
                                        (
                                            lesson.content as unknown as {
                                                launchUrl: string;
                                            }
                                        ).launchUrl
                                    }
                                />
                            )}
                        {isViewerEnrolled &&
                            !isPreview &&
                            !isUnit &&
                            !isActivity &&
                            !isMediaKind && (
                            <div className="mt-8 flex flex-col gap-4">
                                <div className="flex justify-start">
                                    {isCompleted ? (
                                        <Button
                                            theme={theme.theme}
                                            disabled
                                            className="flex gap-1.5 items-center"
                                        >
                                            <Check className="h-4 w-4 text-current" />
                                            {COURSE_PROGRESS_COMPLETED}
                                        </Button>
                                    ) : (
                                        <Button
                                            theme={theme.theme}
                                            onClick={markAsCompleted}
                                            disabled={loading}
                                            className="flex gap-1.5 items-center"
                                        >
                                            {COURSE_PROGRESS_MARK_COMPLETED}
                                        </Button>
                                    )}
                                </div>
                            </div>
                        )}
                    </>
                )}
                {lesson && !embedded && (isViewerEnrolled || isPreview) && (
                    <div className="sticky bottom-6 z-20 pointer-events-none w-full flex justify-end pointer-events-auto mt-auto pb-6 pr-6">
                        <div className="flex gap-2">
                            {lesson.prevLesson ? (
                                <Link
                                    href={appendCourseViewerSessionParamsToHref(
                                        `${path}/${slug}/${lesson.courseId}/${lesson.prevLesson}`,
                                        viewerSessionParams,
                                    )}
                                >
                                    <Button
                                        theme={theme.theme}
                                        variant="secondary"
                                        size="icon"
                                        disabled={loading}
                                        aria-label={COURSE_PROGRESS_PREV}
                                    >
                                        <ArrowLeft className="h-4 w-4" />
                                    </Button>
                                </Link>
                            ) : (
                                <Link
                                    href={appendCourseViewerSessionParamsToHref(
                                        `${path}/${slug}/${lesson.courseId}`,
                                        viewerSessionParams,
                                    )}
                                >
                                    <Button
                                        theme={theme.theme}
                                        variant="secondary"
                                        size="icon"
                                        disabled={loading}
                                        aria-label={COURSE_PROGRESS_INTRO}
                                    >
                                        <ArrowLeft className="h-4 w-4" />
                                    </Button>
                                </Link>
                            )}
                            {lesson.nextLesson ? (
                                <Link
                                    href={appendCourseViewerSessionParamsToHref(
                                        `${path}/${slug}/${lesson.courseId}/${lesson.nextLesson}`,
                                        viewerSessionParams,
                                    )}
                                >
                                    <Button
                                        theme={theme.theme}
                                        variant="secondary"
                                        size="icon"
                                        disabled={loading}
                                        aria-label={COURSE_PROGRESS_NEXT}
                                    >
                                        <ArrowRight className="h-4 w-4" />
                                    </Button>
                                </Link>
                            ) : (
                                <Link href={exitPath}>
                                    <Button
                                        theme={theme.theme}
                                        variant="secondary"
                                        size="icon"
                                        disabled={loading}
                                        aria-label={COURSE_PROGRESS_FINISH}
                                    >
                                        <ArrowRight className="h-4 w-4" />
                                    </Button>
                                </Link>
                            )}
                        </div>
                    </div>
                )}
            </article>
        </div>
    );
};
