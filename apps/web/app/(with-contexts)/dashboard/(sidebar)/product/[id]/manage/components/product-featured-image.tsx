"use client";

import { useContext, useState } from "react";
import { Separator } from "@/components/ui/separator";
import { MediaSelector, useToast } from "@courselit/components-library";
import { Media, Profile } from "@courselit/common-models";
import { AddressContext, ProfileContext } from "@components/contexts";
import { MIMETYPE_IMAGE } from "@ui-config/constants";
import {
    APP_MESSAGE_COURSE_SAVED,
    TOAST_TITLE_ERROR,
    TOAST_TITLE_SUCCESS,
} from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";
import { isResource } from "@/lib/product-kinds";
import FeaturedImageAnchor from "@components/admin/featured-image-anchor";

const MUTATION_UPDATE_FEATURED_IMAGE = `
    mutation UpdateFeaturedImage($courseId: String!, $media: MediaInput) {
        updateCourse(courseData: {
            id: $courseId
            featuredImage: $media
        }) {
            courseId
        }
    }
`;

// The product page's own picture (details.pageCover), saved on its own so the other details are kept.
const MUTATION_UPDATE_PAGE_COVER = `
    mutation UpdatePageCover($courseId: String!, $details: String!) {
        updateCourse(courseData: { id: $courseId, details: $details }) {
            courseId
        }
    }
`;

interface ProductFeaturedImageProps {
    product: any;
}

export default function ProductFeaturedImage({
    product,
}: ProductFeaturedImageProps) {
    const { toast } = useToast();
    const address = useContext(AddressContext);
    const profile = useContext(ProfileContext);
    const fetch = useGraphQLFetch();
    const [loading, setLoading] = useState(false);
    const [featuredImage, setFeaturedImage] = useState<any>(
        product?.featuredImage || {},
    );
    const [pageCover, setPageCover] = useState<any>(
        product?.details?.pageCover || {},
    );

    const savePageCover = async (media?: Media) => {
        if (!product?.courseId) return;
        try {
            setLoading(true);
            const response = await fetch
                .setPayload({
                    query: MUTATION_UPDATE_PAGE_COVER,
                    variables: {
                        courseId: product.courseId,
                        details: JSON.stringify({
                            onlyPageCover: true,
                            pageCover: media
                                ? {
                                      mediaId: media.mediaId,
                                      file: media.file,
                                      thumbnail: media.thumbnail,
                                      caption: media.caption,
                                      originalFileName: media.originalFileName,
                                  }
                                : null,
                        }),
                    },
                })
                .build()
                .exec();
            if (response?.updateCourse) {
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

    const saveFeaturedImage = async (media?: Media) => {
        if (!product?.courseId) return;

        try {
            setLoading(true);
            const response = await fetch
                .setPayload({
                    query: MUTATION_UPDATE_FEATURED_IMAGE,
                    variables: {
                        courseId: product.courseId,
                        media: media || null,
                    },
                })
                .build()
                .exec();

            if (response?.updateCourse) {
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
        <div className="space-y-8">
            <div className="space-y-4">
                <h2 className="text-base font-semibold">Featured image</h2>
                <p className="text-sm text-muted-foreground">
                    {isResource(product ?? {})
                        ? "The cover picture"
                        : "The hero image for your course"}
                </p>
                <MediaSelector
                    library
                    title=""
                    src={(featuredImage && (featuredImage.file || featuredImage.thumbnail)) || ""}
                    srcTitle={
                        (featuredImage && featuredImage.originalFileName) || ""
                    }
                    onSelection={(media?: Media) => {
                        if (media) {
                            setFeaturedImage(media);
                        }
                        saveFeaturedImage(media);
                    }}
                    mimeTypesToShow={[...MIMETYPE_IMAGE]}
                    access="public"
                    strings={{}}
                    profile={profile as unknown as Profile}
                    address={address}
                    mediaId={(featuredImage && featuredImage.mediaId) || ""}
                    onRemove={() => {
                        setFeaturedImage({});
                        saveFeaturedImage();
                    }}
                    type="course"
                    disabled={loading}
                />
                <FeaturedImageAnchor
                    courseId={product?.courseId}
                    file={featuredImage?.file || featuredImage?.thumbnail}
                    title={product?.title}
                    initialAnchor={product?.featuredImageAnchor}
                    disabled={loading}
                />
            </div>
            <div className="space-y-4" data-testid="page-cover">
                <h2 className="text-base font-semibold">
                    Picture on the product&apos;s own page (optional)
                </h2>
                <p className="text-sm text-muted-foreground">
                    Shown at the top of this product&apos;s page instead of the
                    featured picture above. The shop, cards and lists keep
                    using the featured picture. Leave empty to use the featured
                    picture on the page too.
                </p>
                <MediaSelector
                    library
                    title=""
                    src={(pageCover && (pageCover.file || pageCover.thumbnail)) || ""}
                    srcTitle={(pageCover && pageCover.originalFileName) || ""}
                    onSelection={(media?: Media) => {
                        if (media) setPageCover(media);
                        savePageCover(media);
                    }}
                    mimeTypesToShow={[...MIMETYPE_IMAGE]}
                    access="public"
                    strings={{}}
                    profile={profile as unknown as Profile}
                    address={address}
                    mediaId={(pageCover && pageCover.mediaId) || ""}
                    onRemove={() => {
                        setPageCover({});
                        savePageCover();
                    }}
                    type="course"
                    disabled={loading}
                />
            </div>
            <Separator />
        </div>
    );
}
