"use client";

import { useState, useCallback, useEffect, useContext, useRef } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
    Trash2,
    FileText,
    Video,
    Headphones,
    FileImage,
    HelpCircle,
    File,
    Tv,
    Package,
    Layers,
    GalleryHorizontal,
    ClipboardCheck,
    Code2,
    CalendarClock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import {
    APP_MESSAGE_LESSON_DELETED,
    BTN_PUBLISH,
    BTN_UNPUBLISH,
    BUTTON_NEW_LESSON_TEXT,
    COURSE_CONTENT_HEADER,
    EDIT_LESSON_TEXT,
    LESSON_EMBED_URL_LABEL,
    LESSON_CONTENT_LABEL,
    LESSON_VISIBILITY,
    LESSON_VISIBILITY_TOOLTIP,
    MANAGE_COURSES_PAGE_HEADING,
    TOAST_TITLE_ERROR,
    TOAST_TITLE_SUCCESS,
    ALPHA_LABEL,
    LESSON_PREVIEW,
} from "@ui-config/strings";
import DashboardContent from "@components/admin/dashboard-content";
import useProduct from "@/hooks/use-product";
import { AddressContext, ServerConfigContext } from "@components/contexts";
import {
    Constants,
    Lesson,
    LessonType,
    TextEditorContent,
    UIConstants,
} from "@courselit/common-models";
import { useToast } from "@courselit/components-library";
import { FetchBuilder } from "@courselit/utils";
import { LessonContentRenderer } from "./lesson-content-renderer";
import { isTextEditorNonEmpty, truncate } from "@ui-lib/utils";
import { Separator } from "@components/ui/separator";
import { emptyDoc as TextEditorEmptyDoc } from "@courselit/text-editor";
import { LessonSkeleton } from "./skeleton";
import DevicePreview from "@components/admin/device-preview";
import {
    capitalWord,
    itemWordFor,
    kindOf,
    isResource,
} from "@/lib/product-kinds";
import { ScormLessonUpload } from "./scorm-lesson-upload";
import { SessionEditor } from "./session-editor";
import QuizResults from "./quiz-results";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";

const { permissions } = UIConstants;

const lessonTypes = [
    { value: Constants.LessonType.TEXT, label: "Text", icon: FileText },
    { value: Constants.LessonType.VIDEO, label: "Video", icon: Video },
    { value: Constants.LessonType.AUDIO, label: "Audio", icon: Headphones },
    { value: Constants.LessonType.PDF, label: "PDF", icon: FileImage },
    { value: Constants.LessonType.FILE, label: "File", icon: File },
    { value: Constants.LessonType.EMBED, label: "Embed", icon: Tv },
    { value: Constants.LessonType.QUIZ, label: "Quiz", icon: HelpCircle },
    { value: Constants.LessonType.SCORM, label: "SCORM", icon: Package },
    {
        value: Constants.LessonType.CAROUSEL,
        label: "Carousel",
        icon: GalleryHorizontal,
    },
    {
        value: Constants.LessonType.ACTIVITY,
        label: "Activity",
        icon: ClipboardCheck,
    },
    { value: Constants.LessonType.SOFTWARE, label: "Software", icon: Code2 },
    {
        value: Constants.LessonType.LIVE,
        label: "Live session",
        icon: CalendarClock,
    },
    { value: Constants.LessonType.UNIT, label: "Session", icon: Layers },
] as const;

type LessonError = Partial<Record<keyof Lesson, string>>;

export default function LessonPage() {
    const router = useRouter();
    const params = useParams();
    const searchParams = useSearchParams();
    const productId = params.id as string;
    const lessonId = searchParams.get("id");
    // Set when adding a part to a unit.
    const parentIdParam = searchParams.get("parent");
    const sectionId = params.section as string;
    const isEditing = !!lessonId;
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    const { toast } = useToast();
    const [errors, setErrors] = useState<LessonError>({});
    const address = useContext(AddressContext);
    const config = useContext(ServerConfigContext);
    const { product, loaded: productLoaded } = useProduct(productId);
    // "lesson" in a course, "track" on an album, and so on.
    const word = itemWordFor(product ? kindOf(product) : "course");
    const Word = capitalWord(word);
    const resourceProduct = product ? isResource(product) : false;
    const breadcrumbs = [
        { label: MANAGE_COURSES_PAGE_HEADING, href: "/dashboard/products" },
        {
            label: product ? truncate(product.title || "", 20) || "..." : "...",
            href: `/dashboard/product/${productId}`,
        },
        {
            label: COURSE_CONTENT_HEADER,
            href: `/dashboard/product/${productId}/content`,
        },
        {
            label: isEditing ? EDIT_LESSON_TEXT : BUTTON_NEW_LESSON_TEXT,
            href: "#",
        },
    ];

    // Use ref to store the originally loaded lesson for comparison
    const loadedLessonRef = useRef<Partial<Lesson> | null>(null);

    const [lesson, setLesson] = useState<Partial<Lesson>>({
        type: product
            ? product.type?.toLowerCase() === UIConstants.COURSE_TYPE_DOWNLOAD
                ? Constants.LessonType.FILE
                : Constants.LessonType.TEXT
            : Constants.LessonType.TEXT,
        title: "",
        content: TextEditorEmptyDoc as unknown as TextEditorContent,
        media: undefined,
        downloadable: false,
        requiresEnrollment: true,
        published: false,
        courseId: productId,
        groupId: sectionId,
    });
    const [content, setContent] = useState<any>(
        lesson.type === Constants.LessonType.TEXT
            ? TextEditorEmptyDoc
            : lesson.type === Constants.LessonType.QUIZ
              ? {}
              : { value: "" },
    );
    const [isLoading, setIsLoading] = useState(isEditing);

    useEffect(() => {
        if (product && !lesson.lessonId) {
            setLesson({
                ...lesson,
                type: (
                    Object.values(Constants.LessonType) as string[]
                ).includes(searchParams.get("type") ?? "")
                    ? (searchParams.get("type") as LessonType)
                    : product.type?.toLowerCase() ===
                        UIConstants.COURSE_TYPE_DOWNLOAD
                      ? Constants.LessonType.FILE
                      : Constants.LessonType.TEXT,
            });
        }
    }, [product]);

    const updateLesson = (updates: Partial<Lesson>) => {
        setLesson({ ...lesson, ...updates });
    };

    useEffect(() => {
        lessonId && loadLesson(lessonId);
    }, [lessonId]);

    const loadLesson = async (id: string) => {
        setIsLoading(true);
        const query = `
            query {
                lesson: getLesson(id: "${id}") {
                    title,
                    downloadable,
                    type,
                    content,
                    media {
                        mediaId,
                        originalFileName,
                        mimeType,
                        size,
                        access,
                        file,
                        thumbnail,
                        caption
                    },
                    requiresEnrollment,
                    published,
                    lessonId,
                    parentLessonId,
                    style,
                    activity,
                    transcript
                }
            }
        `;

        const fetch = new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload(query)
            .setIsGraphQLEndpoint(true)
            .build();

        try {
            const response = await fetch.exec();
            if (response.lesson) {
                const loadedLesson = {
                    ...response.lesson,
                    type: response.lesson.type.toLowerCase() as LessonType,
                    published: response.lesson.published ?? false,
                };

                // Store the loaded lesson in ref for future comparison
                loadedLessonRef.current = loadedLesson;

                setLesson(loadedLesson);
                setContent(response.lesson.content);
            }
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setIsLoading(false);
        }
    };

    const validateLesson = useCallback((): boolean => {
        const newErrors: Partial<Record<keyof Lesson, string>> = {};

        if (!lesson.title?.trim()) {
            newErrors.title = "Please enter a title.";
        }

        switch (lesson.type) {
            case Constants.LessonType.TEXT:
                if (
                    !isTextEditorNonEmpty(
                        content as unknown as TextEditorContent,
                    )
                ) {
                    newErrors.content = "Please enter the content.";
                }
                break;
            case Constants.LessonType.EMBED:
                if (!content.value?.trim()) {
                    newErrors.content = "Please paste a link or an embed code.";
                }
                break;
            case Constants.LessonType.QUIZ:
                if (!content.questions || content.questions.length === 0) {
                    newErrors.content =
                        "Please add at least one question to the quiz.";
                } else {
                    for (const question of content.questions) {
                        if (!question.text.trim()) {
                            newErrors.content = "All questions must have text.";
                            break;
                        }
                        if (question.options.length < 2) {
                            newErrors.content =
                                "Each question must have at least two options.";
                            break;
                        }
                        if (
                            !question.options.some(
                                (option) => option.correctAnswer,
                            )
                        ) {
                            newErrors.content =
                                "Each question must have at least one correct answer.";
                            break;
                        }
                    }
                }
                break;
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    }, [lesson, content]);

    // A part returns to its unit; everything else to the course content list.
    const unitId = parentIdParam ?? lesson.parentLessonId ?? null;
    const lessonBaseUrl = `/dashboard/product/${productId}/content/section/${sectionId}/lesson`;
    const backUrl = unitId
        ? `${lessonBaseUrl}?id=${unitId}`
        : `/dashboard/product/${productId}/content`;

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!validateLesson()) {
            return;
        }

        if (lessonId) {
            await updateLessonOnServer();
        } else {
            await createLessonOnServer();
        }
    };

    const updateLessonOnServer = async () => {
        const query = `
            mutation ($lessonData: LessonUpdateInput!) {
                lesson: updateLesson(lessonData: $lessonData) {
                    lessonId
                }
            }
        `;
        const fetch = new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query,
                variables: {
                    lessonData: {
                        id: lesson?.lessonId,
                        title: lesson?.title,
                        downloadable: lesson?.downloadable,
                        // A unit's content is its list of parts, kept by the parts list.
                        ...(lesson.type === Constants.LessonType.UNIT
                            ? {}
                            : { content: JSON.stringify(content) }),
                        requiresEnrollment: lesson?.requiresEnrollment,
                        published: !!lesson?.published,
                        ...(lesson.type === Constants.LessonType.VIDEO ||
                        lesson.type === Constants.LessonType.AUDIO ||
                        lesson.type === Constants.LessonType.EMBED
                            ? { transcript: lesson.transcript ?? "" }
                            : {}),
                        ...(lesson.type === Constants.LessonType.ACTIVITY
                            ? {
                                  activity: JSON.stringify(
                                      lesson.activity ?? {},
                                  ),
                              }
                            : {}),
                        ...(lesson.style
                            ? { style: JSON.stringify(lesson.style) }
                            : {}),
                    },
                },
            })
            .setIsGraphQLEndpoint(true)
            .build();

        try {
            await fetch.exec();
            toast({
                title: TOAST_TITLE_SUCCESS,
                description: `${Word} updated`,
            });
            router.push(backUrl);
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
        }
    };

    const createLessonOnServer = async () => {
        const query = `
            mutation ($lessonData: LessonInput!) {
                lesson: createLesson(lessonData: $lessonData) {
                    lessonId   
                }
            }
        `;
        const fetch = new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query,
                variables: {
                    lessonData: {
                        title: lesson?.title,
                        downloadable: lesson?.downloadable,
                        type: lesson?.type?.toUpperCase(),
                        content:
                            lesson.type === Constants.LessonType.UNIT
                                ? JSON.stringify({ parts: [] })
                                : JSON.stringify(content),
                        courseId: lesson?.courseId,
                        requiresEnrollment: lesson?.requiresEnrollment,
                        groupId: lesson?.groupId,
                        published: !!lesson?.published,
                        ...(lesson.transcript
                            ? { transcript: lesson.transcript }
                            : {}),
                        ...(parentIdParam
                            ? { parentLessonId: parentIdParam }
                            : {}),
                        ...(lesson.type === Constants.LessonType.ACTIVITY
                            ? {
                                  activity: JSON.stringify(
                                      lesson.activity ?? {},
                                  ),
                              }
                            : {}),
                    },
                },
            })
            .setIsGraphQLEndpoint(true)
            .build();

        try {
            const response = await fetch.exec();
            if (response.lesson) {
                if (
                    [
                        Constants.LessonType.TEXT,
                        Constants.LessonType.EMBED,
                        Constants.LessonType.QUIZ,
                        Constants.LessonType.CAROUSEL,
                        Constants.LessonType.ACTIVITY,
                        Constants.LessonType.SOFTWARE,
                        Constants.LessonType.LIVE,
                    ].includes(lesson.type as any)
                ) {
                    router.replace(backUrl);
                } else {
                    router.replace(
                        `${lessonBaseUrl}?id=${response.lesson.lessonId}`,
                    );
                }
            }
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
        }
    };

    const onLessonDelete = async () => {
        if (lesson?.lessonId) {
            const query = `
                mutation r {
                    result: deleteLesson(id: "${lesson.lessonId}")
                }
            `;
            const fetch = new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload(query)
                .setIsGraphQLEndpoint(true)
                .build();

            try {
                const response = await fetch.exec();

                if (response.result) {
                    toast({
                        title: TOAST_TITLE_SUCCESS,
                        description: `${Word} deleted`,
                    });
                    router.replace(backUrl);
                }
            } catch (err: any) {
                toast({
                    title: TOAST_TITLE_ERROR,
                    description: err.message,
                    variant: "destructive",
                });
            }
        }
    };

    return (
        <DashboardContent
            breadcrumbs={breadcrumbs}
            permissions={[
                permissions.manageAnyCourse,
                permissions.manageCourse,
            ]}
        >
            <header>
                <h1 className="text-4xl font-semibold">
                    {isEditing ? `Edit ${Word}` : `New ${Word}`}
                </h1>
                <p className="text-muted-foreground mt-2">
                    {isEditing
                        ? `Modify the details of your existing ${word}`
                        : `Create a new ${word} for your ${product ? kindOf(product) : "product"}`}
                </p>
            </header>

            {!productLoaded || (isEditing && isLoading) ? (
                <LessonSkeleton />
            ) : (
                <>
                    <form className="space-y-8 mb-4" onSubmit={handleSave}>
                        {product?.type?.toLowerCase() ===
                            UIConstants.COURSE_TYPE_COURSE && (
                            <div className="space-y-4">
                                <Label className="font-semibold">
                                    Lesson Type
                                </Label>
                                <RadioGroup
                                    value={lesson.type}
                                    onValueChange={(type) => {
                                        if (!isEditing) {
                                            updateLesson({
                                                type: type as LessonType,
                                            });
                                            setErrors({});
                                        }
                                    }}
                                    className="flex flex-wrap gap-2"
                                    disabled={isEditing}
                                >
                                    {lessonTypes
                                        .filter(
                                            ({ value }) =>
                                                !unitId ||
                                                value !==
                                                    Constants.LessonType.UNIT,
                                        )
                                        .map(({ value, label, icon: Icon }) => {
                                            const isScormDisabled =
                                                value ===
                                                    Constants.LessonType
                                                        .SCORM &&
                                                !config.cacheEnabled;
                                            const isTypeDisabled =
                                                isEditing &&
                                                value !==
                                                    loadedLessonRef.current?.type?.toLowerCase();
                                            const isDisabled =
                                                isScormDisabled ||
                                                isTypeDisabled;

                                            const cardContent = (
                                                <Label
                                                    key={value}
                                                    htmlFor={
                                                        isDisabled
                                                            ? undefined
                                                            : value
                                                    }
                                                    className={`flex h-[66px] w-[72px] flex-col items-center justify-center gap-1 rounded-md text-center leading-tight border border-black p-1 text-xs ${
                                                        lesson.type === value
                                                            ? "bg-black text-white"
                                                            : "bg-white text-black"
                                                    } ${!isDisabled ? "cursor-pointer hover:bg-neutral-200 hover:text-black" : "opacity-40 cursor-not-allowed"}`}
                                                >
                                                    <RadioGroupItem
                                                        value={value}
                                                        id={value}
                                                        className="sr-only"
                                                        disabled={isDisabled}
                                                    />
                                                    <Icon className="h-5 w-5 shrink-0" />
                                                    <span
                                                        title={
                                                            value ===
                                                            Constants.LessonType
                                                                .SCORM
                                                                ? ALPHA_LABEL
                                                                : undefined
                                                        }
                                                    >
                                                        {label}
                                                    </span>
                                                </Label>
                                            );

                                            if (isScormDisabled) {
                                                return (
                                                    <TooltipProvider
                                                        key={value}
                                                    >
                                                        <Tooltip>
                                                            <TooltipTrigger
                                                                asChild
                                                            >
                                                                {cardContent}
                                                            </TooltipTrigger>
                                                            <TooltipContent>
                                                                <p>
                                                                    Set
                                                                    CACHE_DIR
                                                                    env var to
                                                                    enable SCORM
                                                                </p>
                                                            </TooltipContent>
                                                        </Tooltip>
                                                    </TooltipProvider>
                                                );
                                            }

                                            return cardContent;
                                        })}
                                </RadioGroup>
                            </div>
                        )}

                        <DevicePreview
                            startClosed
                            saved={Boolean(lesson.lessonId && product?.slug)}
                            url={`/course/${product?.slug}/${productId}/${lesson.lessonId}?preview=true`}
                        />

                        <div className="space-y-4">
                            <Label htmlFor="title" className="font-semibold">
                                Title
                            </Label>
                            <Input
                                id="title"
                                placeholder={`Enter ${word} title`}
                                value={lesson.title}
                                onChange={(e) =>
                                    updateLesson({ title: e.target.value })
                                }
                                className={errors.title ? "border-red-500" : ""}
                            />
                            {errors.title && (
                                <p className="text-sm text-red-500">
                                    {errors.title}
                                </p>
                            )}
                        </div>

                        <div className="space-y-4">
                            {[
                                Constants.LessonType.TEXT,
                                Constants.LessonType.EMBED,
                                Constants.LessonType.QUIZ,
                                Constants.LessonType.CAROUSEL,
                                Constants.LessonType.ACTIVITY,
                                Constants.LessonType.SOFTWARE,
                                Constants.LessonType.LIVE,
                            ].includes(lesson.type as any) && (
                                <>
                                    <Label className="font-semibold">
                                        {lesson.type ===
                                        Constants.LessonType.EMBED
                                            ? LESSON_EMBED_URL_LABEL
                                            : LESSON_CONTENT_LABEL}
                                    </Label>
                                    <LessonContentRenderer
                                        lesson={lesson}
                                        lyrics={product?.kind === "album"}
                                        errors={errors}
                                        onContentChange={setContent}
                                        onLessonChange={(updates) => {
                                            setLesson(
                                                Object.assign(
                                                    {},
                                                    lesson,
                                                    updates,
                                                ),
                                            );
                                        }}
                                    />
                                </>
                            )}
                            {product?.type?.toLowerCase() ===
                                Constants.CourseType.COURSE &&
                                lesson.type !== Constants.LessonType.QUIZ && (
                                    <div className="flex items-center justify-between">
                                        <div className="space-y-0.5">
                                            <Label
                                                htmlFor="preview"
                                                className="font-semibold"
                                            >
                                                {LESSON_PREVIEW}
                                            </Label>
                                            <p className="text-sm text-muted-foreground">
                                                {resourceProduct
                                                    ? `Allow people to preview this ${word} without owning it`
                                                    : `Allow students to preview this ${word} without enrolling`}
                                            </p>
                                        </div>
                                        <Switch
                                            id="preview"
                                            checked={!lesson.requiresEnrollment}
                                            onCheckedChange={(checked) =>
                                                updateLesson({
                                                    requiresEnrollment:
                                                        !checked,
                                                })
                                            }
                                        />
                                    </div>
                                )}
                            {[
                                Constants.LessonType.AUDIO,
                                Constants.LessonType.VIDEO,
                                Constants.LessonType.PDF,
                                Constants.LessonType.FILE,
                            ].includes(lesson.type as any) && (
                                <div className="flex items-center justify-between rounded-md border p-4">
                                    <div className="space-y-0.5">
                                        <Label
                                            htmlFor="downloadable"
                                            className="font-semibold"
                                        >
                                            Allow download
                                        </Label>
                                        <p className="text-sm text-muted-foreground">
                                            {`People who ${resourceProduct ? "own this" : "are enrolled"} can download this ${word}. Off by default.`}
                                        </p>
                                    </div>
                                    <Switch
                                        id="downloadable"
                                        checked={!!lesson.downloadable}
                                        onCheckedChange={(checked) =>
                                            updateLesson({
                                                downloadable: checked,
                                            })
                                        }
                                    />
                                </div>
                            )}

                            <div className="flex items-center justify-between">
                                <div className="space-y-0.5">
                                    <Label
                                        htmlFor="published"
                                        className="font-semibold"
                                    >
                                        {LESSON_VISIBILITY}
                                    </Label>
                                    <p className="text-sm text-muted-foreground">
                                        {`When unpublished, this ${word} is hidden from ${resourceProduct ? "people who own it" : "enrolled learners"}.`}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-sm text-muted-foreground">
                                        {lesson.published
                                            ? "Published (visible)"
                                            : "Draft (hidden)"}
                                    </span>
                                    <Switch
                                        id="published"
                                        checked={!!lesson.published}
                                        onCheckedChange={(checked) =>
                                            updateLesson({
                                                published: checked,
                                            })
                                        }
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center justify-between pt-6">
                            <Dialog
                                open={isDeleteDialogOpen}
                                onOpenChange={setIsDeleteDialogOpen}
                            >
                                <DialogTrigger asChild>
                                    <Button variant="outline">
                                        <Trash2 className="mr-2 h-4 w-4" />
                                        Delete
                                    </Button>
                                </DialogTrigger>
                                <DialogContent>
                                    <DialogHeader>
                                        <DialogTitle>
                                            {`Are you sure you want to delete this ${word}?`}
                                        </DialogTitle>
                                        <DialogDescription>
                                            This action cannot be undone. This
                                            will permanently delete the {word}
                                            {lesson.title &&
                                                ` "${lesson.title}"`}{" "}
                                            and remove it from our servers.
                                        </DialogDescription>
                                    </DialogHeader>
                                    <DialogFooter>
                                        <Button
                                            variant="outline"
                                            onClick={() =>
                                                setIsDeleteDialogOpen(false)
                                            }
                                        >
                                            Cancel
                                        </Button>
                                        <Button
                                            variant="destructive"
                                            onClick={() => {
                                                setIsDeleteDialogOpen(false);
                                                onLessonDelete();
                                            }}
                                        >
                                            Delete
                                        </Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                            <div className="space-x-2">
                                <Button variant="outline" asChild>
                                    <Link href={backUrl}>Cancel</Link>
                                </Button>
                                <Button type="submit">
                                    {isEditing ? "Update" : "Save"} {Word}
                                </Button>
                            </div>
                        </div>
                    </form>
                    {lesson.type === Constants.LessonType.QUIZ &&
                        lesson.lessonId && (
                            <QuizResults
                                lessonId={lesson.lessonId}
                                title={lesson.title ?? ""}
                            />
                        )}
                    {[
                        Constants.LessonType.VIDEO,
                        Constants.LessonType.AUDIO,
                        Constants.LessonType.PDF,
                        Constants.LessonType.FILE,
                    ].includes(lesson.type as any) && (
                        <>
                            <Separator />
                            <div className="space-y-4">
                                <Label className="font-semibold">Media</Label>
                                <LessonContentRenderer
                                    lesson={lesson}
                                    lyrics={product?.kind === "album"}
                                    errors={errors}
                                    onContentChange={setContent}
                                    onLessonChange={(updates) => {
                                        setLesson(
                                            Object.assign({}, lesson, updates),
                                        );
                                    }}
                                />
                            </div>
                        </>
                    )}
                    {lesson.type === Constants.LessonType.UNIT &&
                        lesson.lessonId && (
                            <>
                                <Separator />
                                <SessionEditor
                                    unitId={lesson.lessonId}
                                    courseId={productId}
                                    groupId={sectionId}
                                />
                            </>
                        )}
                    {lesson.type === Constants.LessonType.SCORM &&
                        lesson.lessonId && (
                            <>
                                <Separator />
                                <ScormLessonUpload
                                    lessonId={lesson.lessonId}
                                    content={lesson.content as any}
                                    onUploadComplete={(newContent) => {
                                        setLesson({
                                            ...lesson,
                                            content: newContent,
                                        });
                                        setContent(newContent);
                                    }}
                                />
                            </>
                        )}
                </>
            )}
        </DashboardContent>
    );
}
