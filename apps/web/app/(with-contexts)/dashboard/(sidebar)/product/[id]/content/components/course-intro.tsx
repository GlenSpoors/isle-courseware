"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { Editor, emptyDoc as TextEditorEmptyDoc } from "@courselit/text-editor";
import { MediaSelector, useToast } from "@courselit/components-library";
import type { Media, Profile } from "@courselit/common-models";
import { AddressContext, ProfileContext } from "@components/contexts";
import { MIMETYPE_IMAGE } from "@ui-config/constants";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import FeaturedImageAnchor from "@components/admin/featured-image-anchor";

const SAVE_BANNER = `
    mutation ($courseId: String!, $media: MediaInput) {
        updateCourse(courseData: { id: $courseId, featuredImage: $media }) { courseId }
    }
`;
const SAVE_INTRO = `
    mutation ($courseId: String!, $description: String!) {
        updateCourse(courseData: { id: $courseId, description: $description }) { courseId }
    }
`;

/**
 * The optional banner picture and introduction text that students see at the top of the
 * course. Same fields as on the Manage page: edited here, next to the content.
 */
export default function CourseIntro({ product }: { product: any }) {
    const address = useContext(AddressContext);
    const { profile } = useContext(ProfileContext);
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [banner, setBanner] = useState<Partial<Media>>(
        product?.featuredImage || {},
    );
    const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const latest = useRef<any>(null);

    const fail = (err: any) =>
        toast({
            title: TOAST_TITLE_ERROR,
            description: err.message,
            variant: "destructive",
        });

    const saveBanner = async (media?: Media) => {
        setBanner(media ?? {});
        try {
            await fetch
                .setPayload({
                    query: SAVE_BANNER,
                    variables: {
                        courseId: product.courseId,
                        media: media || null,
                    },
                })
                .build()
                .exec();
        } catch (err: any) {
            fail(err);
        }
    };

    const saveIntro = async () => {
        if (!latest.current) return;
        setState("saving");
        try {
            await fetch
                .setPayload({
                    query: SAVE_INTRO,
                    variables: {
                        courseId: product.courseId,
                        description: JSON.stringify(latest.current),
                    },
                })
                .build()
                .exec();
            setState("saved");
        } catch (err: any) {
            setState("idle");
            fail(err);
        }
    };
    const saveIntroRef = useRef(saveIntro);
    saveIntroRef.current = saveIntro;

    useEffect(
        () => () => {
            if (timer.current) {
                clearTimeout(timer.current);
                saveIntroRef.current();
            }
        },
        [],
    );

    let initial: any = TextEditorEmptyDoc;
    try {
        if (product?.description) initial = JSON.parse(product.description);
    } catch {
        initial = TextEditorEmptyDoc;
    }

    return (
        <section
            className="mb-8 space-y-6 rounded-md border p-4"
            data-testid="course-intro"
        >
            <div>
                <h2 className="font-semibold">Course introduction (optional)</h2>
                <p className="text-sm text-muted-foreground">
                    The banner picture and text students see at the top of the
                    course.
                </p>
            </div>
            <div className="space-y-2">
                <Label>Banner picture</Label>
                <MediaSelector
                    library
                    title=""
                    src={banner.file || banner.thumbnail || ""}
                    srcTitle={banner.originalFileName || ""}
                    onSelection={(media?: Media) => media && saveBanner(media)}
                    onRemove={() => saveBanner(undefined)}
                    mimeTypesToShow={[...MIMETYPE_IMAGE]}
                    access="public"
                    strings={{}}
                    profile={profile as Profile}
                    address={address}
                    mediaId={banner.mediaId || ""}
                    type="course"
                />
                <FeaturedImageAnchor
                    courseId={product.courseId}
                    file={banner.file}
                    title={product?.title}
                    initialAnchor={product?.featuredImageAnchor}
                />
            </div>
            <div className="space-y-2">
                <Label>Introduction text</Label>
                <Editor
                    initialContent={initial}
                    onChange={(doc: any) => {
                        latest.current = doc;
                        setState("idle");
                        if (timer.current) clearTimeout(timer.current);
                        timer.current = setTimeout(() => {
                            timer.current = null;
                            saveIntroRef.current();
                        }, 1000);
                    }}
                    url={address.backend}
                    placeholder="Write a short introduction to the course…"
                />
                <p className="text-xs text-muted-foreground">
                    {state === "saving" && "Saving…"}
                    {state === "saved" && "Saved"}
                </p>
            </div>
        </section>
    );
}
