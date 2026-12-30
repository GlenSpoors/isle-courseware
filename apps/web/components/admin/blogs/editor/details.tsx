import React, { FormEvent, useContext, useEffect, useState } from "react";
import {
    MediaSelector,
    Form,
    FormField,
    Button,
    PageBuilderPropertyHeader,
    useToast,
} from "@courselit/components-library";
import useCourse from "./course-hook";
import { DEFAULT_BLOG_TAGS } from "@/lib/blog-tags";
import { FetchBuilder } from "@courselit/utils";
import {
    APP_MESSAGE_COURSE_SAVED,
    BUTTON_SAVE,
    COURSE_CONTENT_HEADER,
    TOAST_TITLE_ERROR,
    FORM_FIELD_FEATURED_IMAGE,
    TOAST_TITLE_SUCCESS,
    TEXT_EDITOR_PLACEHOLDER,
} from "@/ui-config/strings";
import { MIMETYPE_IMAGE } from "@/ui-config/constants";
import { Media, Profile } from "@courselit/common-models";
import { AddressContext, ProfileContext } from "@components/contexts";
import { Editor, emptyDoc as TextEditorEmptyDoc } from "@courselit/text-editor";

interface DetailsProps {
    id: string;
}

export default function Details({ id }: DetailsProps) {
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState(TextEditorEmptyDoc);
    const [featuredImage, setFeaturedImage] = useState<Partial<Media>>({});
    const [tags, setTags] = useState<string[]>([]);
    const [newTag, setNewTag] = useState("");
    const [refreshDetails, setRefreshDetails] = useState(0);
    const [loading, setLoading] = useState(false);
    const address = useContext(AddressContext);
    const { profile } = useContext(ProfileContext);
    const course = useCourse(id);
    const { toast } = useToast();

    useEffect(() => {
        if (course) {
            setTitle(course.title || "");
            setDescription(
                course.description
                    ? JSON.parse(course.description)
                    : TextEditorEmptyDoc,
            );
            setFeaturedImage(course.featuredImage || {});
            setTags((course as any).tags || []);
            setRefreshDetails(refreshDetails + 1);
        }
    }, [course]);

    const updateDetails = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();

        const mutation = `
            mutation ($courseId: String!, $title: String!, $description: String) {
                updateCourse(courseData: {
                    id: $courseId
                    title: $title
                    description: $description
                }) {
                    courseId 
                }
            }
        `;
        const fetch = new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query: mutation,
                variables: {
                    courseId: course!.courseId,
                    title: title,
                    description: JSON.stringify(description),
                },
            })
            .setIsGraphQLEndpoint(true)
            .build();
        try {
            setLoading(true);
            await fetch.exec();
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

    const saveTags = async (next: string[]) => {
        setTags(next);
        try {
            await new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload({
                    query: `mutation ($courseId: String!, $tags: [String]) { updateCourse(courseData: { id: $courseId, tags: $tags }) { courseId } }`,
                    variables: { courseId: course!.courseId, tags: next },
                })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec();
        } catch (err: any) {
            toast({ title: TOAST_TITLE_ERROR, description: err.message, variant: "destructive" });
        }
    };
    const toggleTag = (tag: string) =>
        saveTags(tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag]);
    const addTag = () => {
        const tag = newTag.trim().replace(/\s+/g, " ").slice(0, 30);
        setNewTag("");
        if (!tag || tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return;
        const known = DEFAULT_BLOG_TAGS.find((t) => t.toLowerCase() === tag.toLowerCase());
        saveTags([...tags, known || tag]);
    };

    const saveFeaturedImage = async (media?: Media) => {
        const mutation = `
            mutation ($courseId: String!, $media: MediaInput) {
                updateCourse(courseData: {
                    id: $courseId
                    featuredImage: $media
                }) {
                    courseId
                }
            }
        `;
        const fetch = new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query: mutation,
                variables: {
                    courseId: course?.courseId,
                    media: media || null,
                },
            })
            .setIsGraphQLEndpoint(true)
            .build();
        try {
            setLoading(true);
            const response = await fetch.exec();
            if (response.updateCourse) {
                toast({
                    title: TOAST_TITLE_SUCCESS,
                    description: APP_MESSAGE_COURSE_SAVED,
                });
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

    return (
        <div className="flex flex-col gap-4">
            <Form onSubmit={updateDetails} className="flex flex-col gap-4">
                <FormField
                    required
                    label="Title"
                    name="title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                />
                <PageBuilderPropertyHeader label={COURSE_CONTENT_HEADER} />
                <Editor
                    initialContent={description}
                    refresh={refreshDetails}
                    onChange={(state: any) => setDescription(state)}
                    url={address.backend}
                    placeholder={TEXT_EDITOR_PLACEHOLDER}
                    onError={(err: any) => {
                        toast({
                            title: TOAST_TITLE_ERROR,
                            description: err,
                            variant: "destructive",
                        });
                    }}
                />
                <div>
                    <Button type="submit" disabled={loading}>
                        {BUTTON_SAVE}
                    </Button>
                </div>
            </Form>
            <hr />
            <div className="flex flex-col gap-2" data-testid="blog-tags-editor">
                <PageBuilderPropertyHeader label="Tags" />
                <div className="flex flex-wrap gap-1">
                    {DEFAULT_BLOG_TAGS.concat(tags.filter((t) => !DEFAULT_BLOG_TAGS.includes(t))).map((tag) => (
                        <button
                            key={tag}
                            type="button"
                            aria-pressed={tags.includes(tag)}
                            onClick={() => toggleTag(tag)}
                            className={`rounded-full border border-black px-2.5 py-0.5 text-sm ${tags.includes(tag) ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                        >
                            {tag}
                        </button>
                    ))}
                </div>
                <div className="flex gap-2">
                    <input
                        className="h-8 rounded border border-black px-2 text-sm"
                        placeholder="Add a tag"
                        value={newTag}
                        onChange={(e) => setNewTag(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                addTag();
                            }
                        }}
                    />
                    <button type="button" onClick={addTag} className="h-8 rounded border border-black bg-white px-2 text-sm text-black hover:bg-neutral-200">
                        Add
                    </button>
                </div>
            </div>
            <hr />
            <MediaSelector
                library
                title={FORM_FIELD_FEATURED_IMAGE}
                src={(featuredImage && (featuredImage.file || featuredImage.thumbnail)) || ""}
                srcTitle={
                    (featuredImage && featuredImage.originalFileName) || ""
                }
                onSelection={(media?: Media) => {
                    media && setFeaturedImage(media);
                    saveFeaturedImage(media);
                }}
                mimeTypesToShow={[...MIMETYPE_IMAGE]}
                access="public"
                strings={{}}
                profile={profile as Profile}
                address={address}
                mediaId={(featuredImage && featuredImage.mediaId) || ""}
                onRemove={() => {
                    setFeaturedImage({});
                    saveFeaturedImage();
                }}
                type="course"
            />
        </div>
    );
}
