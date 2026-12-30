import React from "react";
import { Image, Link, Skeleton } from "@courselit/components-library";
import { Badge, PageCardHeader, Subheader1 } from "@courselit/page-primitives";
import { PageCardContent } from "@courselit/page-primitives";
import { PageCard, PageCardImage } from "@courselit/page-primitives";
import { ThemeStyle } from "@courselit/page-models";

export function ProductCard({
    title,
    user,
    theme,
    href,
    image,
    badgeChildren,
    ownedNote,
    badgeBelow = false,
    square = false,
    anchorY,
}: {
    title: string;
    user: {
        name: string;
        thumbnail: string;
    };
    theme?: ThemeStyle;
    href: string;
    image: string;
    badgeChildren?: any;
    /** A short note shown under the profile picture and name (e.g. "You own this"), so it is never squeezed. */
    ownedNote?: string;
    /** Put the badge (e.g. "Get it free") on its own line under the profile picture and name, centred. */
    badgeBelow?: boolean;
    /** Show the picture as a square; `anchorY` (0 top … 100 bottom) picks the part that shows. */
    square?: boolean;
    anchorY?: number;
}) {
    return (
        // `grow`: in a card grid the card fills its cell, so every card is the same size.
        <Link href={href} className="flex grow">
            <PageCard
                isLink={true}
                className="flex flex-col overflow-hidden w-full"
                theme={theme}
            >
                <PageCardImage
                    src={image}
                    alt={title}
                    className={`${square ? "aspect-square" : "aspect-video"} object-cover`}
                    style={
                        square && typeof anchorY === "number"
                            ? { objectPosition: `50% ${anchorY}%` }
                            : undefined
                    }
                    theme={theme}
                />
                <PageCardContent theme={theme} className="flex flex-col grow">
                    <PageCardHeader
                        theme={theme}
                        className="grow"
                        title={title}
                        data-long={title.length > 36 ? "" : undefined}
                    >
                        {/* Two lines at most, so a long name never makes the card taller. */}
                        <span
                            style={{
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                                overflowWrap: "anywhere",
                            }}
                        >
                            {title}
                        </span>
                    </PageCardHeader>
                    <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-1 min-w-0">
                            <div className="flex items-center gap-2">
                                <Image
                                    src={user?.thumbnail}
                                    alt={user?.name || "User Avatar"}
                                    width="w-8"
                                    height="h-8"
                                    className="rounded-full"
                                    objectFit="cover"
                                />
                                <Subheader1
                                    theme={theme}
                                    className={`${theme?.typography?.header4?.fontFamily ?? ""} !font-normal !leading-tight`}
                                >
                                    {user?.name}
                                </Subheader1>
                            </div>
                            {ownedNote && (
                                <Badge theme={theme}>
                                    <span data-testid="owned-note">{ownedNote}</span>
                                </Badge>
                            )}
                        </div>
                        {badgeChildren && !badgeBelow && (
                            <Badge theme={theme}>{badgeChildren}</Badge>
                        )}
                    </div>
                    {badgeChildren && badgeBelow && (
                        <div className="flex justify-center pt-2" data-testid="badge-below">
                            <Badge theme={theme}>{badgeChildren}</Badge>
                        </div>
                    )}
                </PageCardContent>
            </PageCard>
        </Link>
    );
}

export function ProductCardSkeleton({
    theme,
    square = false,
}: {
    theme?: ThemeStyle;
    square?: boolean;
}) {
    return (
        <PageCard className="overflow-hidden" theme={theme}>
            <Skeleton
                className={`${square ? "aspect-square" : "aspect-video"} w-full`}
            />
            <PageCardContent theme={theme}>
                <Skeleton className="h-6 w-3/4 mb-4" />
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1">
                        <Skeleton className="w-12 h-12 rounded-full" />
                        <Skeleton className="h-5 w-32" />
                    </div>
                    <Skeleton className="h-6 w-24" />
                </div>
            </PageCardContent>
        </PageCard>
    );
}
