import { Constants } from "@courselit/common-models";

export interface FeaturedImage {
    file: string;
    thumbnail: string;
}

export interface Entity {
    id: string;
    title: string;
    slug?: string;
    membersCount?: number;
    totalLessons?: number;
    completedLessonsCount?: number;
    featuredImage: FeaturedImage;
    featuredImageAnchor?: number;
    type:
        | typeof Constants.CourseType.COURSE
        | typeof Constants.CourseType.DOWNLOAD;
    certificateId?: string;
    kind?: string;
    brand?: string;
    // Marked by the person as owned on another platform: the card links there.
    elsewhere?: { label: string; url: string }[];
}

export interface ContentItem {
    entity: Entity;
    entityType: "community" | "course";
}
