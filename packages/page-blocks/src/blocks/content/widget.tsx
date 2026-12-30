import React from "react";
import { useEffect, useState } from "react";
import {
    Course,
    Group,
    Lesson,
    LessonType,
    WidgetProps,
} from "@courselit/common-models";
import Settings from "./settings";
import { FetchBuilder } from "@courselit/utils";
import {
    Link,
    LessonIcon,
    Skeleton,
    useToast,
    Badge,
    Accordion,
    AccordionItem,
    AccordionTrigger,
    AccordionContent,
} from "@courselit/components-library";
import { TextRenderer } from "../../components";
import {
    Header2,
    Text1,
    Subheader1,
    Section,
} from "@courselit/page-primitives";
import { ThemeStyle } from "@courselit/page-models";

interface CourseWithGroups extends Course {
    groups: Group[];
    lessons: Lesson[];
}

export default function Widget({
    settings: {
        title,
        description,
        headerAlignment,
        cssId,
        maxWidth,
        verticalPadding,
        openByDefault = true,
        customDescription,
        customContent,
        contentText,
    },
    state,
    pageData: product,
    editing,
}: WidgetProps<Settings>): JSX.Element {
    const { theme } = state;
    const overiddenTheme: ThemeStyle = JSON.parse(JSON.stringify(theme.theme));
    overiddenTheme.structure.page.width =
        maxWidth || theme.theme.structure.page.width;
    // A tight section by default: the gap above the title is much tighter than the theme usual one.
    overiddenTheme.structure.section.padding.y = verticalPadding || "py-4";

    const [course, setCourse] = useState<CourseWithGroups>();
    const [formattedCourse, setFormattedCourse] = useState<
        Record<string, Lesson[]>
    >({});
    const { toast } = useToast();

    useEffect(() => {
        if (product.courseId) {
            loadCourse(product.courseId as string);
        }
    }, [product]);

    const loadCourse = async (courseId: string) => {
        const query = `
            query {
                course: getCourse(id: "${courseId}", asGuest: true) {
                    title,
                    description,
                    type,
                    kind,
                    lessons {
                        id,
                        title,
                        groupId,
                        lessonId,
                        type,
                        requiresEnrollment
                    },
                    groups {
                        id,
                        name,
                        rank,
                        lessonsOrder
                    },
                    courseId,
                    cost,
                    featuredImage {
                        mediaId,
                        originalFileName,
                        mimeType,
                        size,
                        access,
                        file,
                        thumbnail,
                        caption
                    },
                    published,
                    privacy,
                    pageId,
                    slug
                }
            }
        `;
        const fetch = new FetchBuilder()
            .setUrl(`${state.address.backend}/api/graph`)
            .setPayload(query)
            .setIsGraphQLEndpoint(true)
            .build();
        try {
            const response = await fetch.exec();
            if (response.course) {
                setCourse(response.course);
            }
        } catch (err: any) {
            toast({
                title: "Error",
                description: err.message,
                variant: "destructive",
            });
        }
    };

    useEffect(() => {
        if (course) {
            const formattedCourse: Record<string, Lesson[]> = {};
            course.groups.map((group) => {
                formattedCourse[group.name] = course.lessons
                    .filter((lesson: Lesson) => lesson.groupId === group.id)
                    .sort(
                        (a: any, b: any) =>
                            group.lessonsOrder?.indexOf(a.lessonId) -
                            group.lessonsOrder?.indexOf(b.lessonId),
                    );
            });
            setFormattedCourse(formattedCourse);
        }
    }, [course]);

    // Visitors never see an empty list or an empty section. (The page editor still does.)
    const groupNames = Object.keys(formattedCourse).filter(
        (name) => editing || formattedCourse[name].length > 0,
    );
    // An album, book and so on is not a course: one section is shown as a plain list, and nothing is a "lesson".
    const isCourse = ((course as any)?.kind ?? "course") === "course";

    // The description is the product's own unless one was written here (blocks made before this keep theirs).
    const writeOwn = customDescription ?? !!description;
    let shownDescription: any = undefined;
    if (writeOwn) shownDescription = description;
    else if (course?.description) {
        try {
            shownDescription = JSON.parse(course.description);
        } catch {
            shownDescription = undefined;
        }
    }

    if (customContent && contentText) {
        return (
            <Section theme={overiddenTheme} id={cssId}>
                <div className="flex flex-col gap-2">
                    <div
                        className={`flex flex-col mb-1 ${headerAlignment === "center" ? "items-center" : "items-start"}`}
                    >
                        <Header2 theme={overiddenTheme} className="mb-1">
                            {title}
                        </Header2>
                        {shownDescription && (
                            <div className={headerAlignment === "center" ? "text-center" : "text-left"}>
                                <Subheader1 theme={overiddenTheme} component="span">
                                    <TextRenderer json={shownDescription} theme={overiddenTheme} />
                                </Subheader1>
                            </div>
                        )}
                    </div>
                    <div data-testid="custom-content">
                        <TextRenderer json={contentText} theme={overiddenTheme} />
                    </div>
                </div>
            </Section>
        );
    }

    if (course && !editing && course.lessons.length === 0) {
        return <></>;
    }

    return (
        <Section theme={overiddenTheme} id={cssId}>
            <div className={`flex flex-col gap-2`}>
                <div
                    className={`flex flex-col mb-1 ${
                        headerAlignment === "center"
                            ? "items-center"
                            : "items-start"
                    }`}
                >
                    <Header2 theme={overiddenTheme} className="mb-1">
                        {title}
                    </Header2>
                    {shownDescription && (
                        <div
                            className={`${
                                headerAlignment === "center"
                                    ? "text-center"
                                    : "text-left"
                            }`}
                        >
                            <Subheader1 theme={overiddenTheme} component="span">
                                <TextRenderer
                                    json={shownDescription}
                                    theme={overiddenTheme}
                                />
                            </Subheader1>
                        </div>
                    )}
                </div>
                {!course && (
                    <div className="flex flex-col gap-2">
                        {[1, 2, 3, 4].map((item) => (
                            <div key={item}>
                                <div className="flex gap-2 items-center mb-2">
                                    <Skeleton className="h-8 w-full" />
                                    <Skeleton className="h-6 w-[100px] rounded-[300px]" />
                                    <Skeleton className="h-6 w-6" />
                                </div>
                                <hr className="w-full border-border" />
                            </div>
                        ))}
                    </div>
                )}
                {course && !isCourse && groupNames.length === 1 && (
                    <div>{renderLessons(groupNames[0])}</div>
                )}
                {course &&
                    groupNames.length > (isCourse ? 0 : 1) &&
                    (openByDefault ? (
                        <Accordion
                            key={`open-${groupNames.length}`}
                            type="multiple"
                            defaultValue={groupNames}
                        >
                            {renderItems()}
                        </Accordion>
                    ) : (
                        <Accordion type="single" collapsible>
                            {renderItems()}
                        </Accordion>
                    ))}
            </div>
        </Section>
    );

    function renderItems() {
        return groupNames.map((group) => (
            <AccordionItem value={group} key={group}>
                <AccordionTrigger>
                    <div className="flex grow justify-between mr-2">
                        <Text1 theme={overiddenTheme} className="text-left">
                            {group}
                        </Text1>
                        <Badge variant="outline">
                            {`${formattedCourse[group].length} ${
                                isCourse ? "lesson" : "item"
                            }${formattedCourse[group].length === 1 ? "" : "s"}`}
                        </Badge>
                    </div>
                </AccordionTrigger>
                <AccordionContent>{renderLessons(group)}</AccordionContent>
            </AccordionItem>
        ));
    }

    function renderLessons(group: string) {
        return formattedCourse[group].map((lesson: Lesson) => (
            <Link
                key={lesson.lessonId}
                href={`/course/${course!.slug}/${
                    course!.courseId
                }/${lesson.lessonId}`}
            >
                <div className="flex justify-between items-center gap-2 py-2 px-2 hover:bg-muted rounded transition-colors">
                    <span className="flex items-center gap-2">
                        <LessonIcon type={lesson.type as LessonType} />

                        <Text1 theme={overiddenTheme}>{lesson.title}</Text1>
                    </span>

                    {!lesson.requiresEnrollment && (
                        <Badge variant="outline">Preview</Badge>
                    )}
                </div>
            </Link>
        ));
    }
}
