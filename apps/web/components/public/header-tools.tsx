"use client";

import { useContext } from "react";
import NextLink from "next/link";
import { BookOpen, CalendarDays, Briefcase as ImageIcon, Rss } from "lucide-react";
import { ProfileContext } from "@components/contexts";
import { NotificationsViewer } from "@components/notifications-viewer";
import { MY_COURSES_HEADER, MY_MEDIA_HEADER } from "@ui-config/strings";

const ICON_LINK =
    "flex h-[34px] w-[34px] items-center justify-center rounded-full hover:bg-foreground/10";

/**
 * One of the icons a signed-in member has at hand in the site header (media, courses, feed, calendar, notifications).
 * Which are shown, and in what order, is set in the header's settings (Icons).
 */
export default function HeaderTool({ id }: { id: string }) {
    const { profile } = useContext(ProfileContext);
    if (!profile?.userId) return null;
    switch (id) {
        case "media":
            return (
                <NextLink href="/dashboard/my-content/media" title={MY_MEDIA_HEADER} aria-label={MY_MEDIA_HEADER} className={ICON_LINK}>
                    <ImageIcon className="h-4 w-4" />
                </NextLink>
            );
        case "courses":
            return (
                <NextLink href="/dashboard/my-content/courses" title={MY_COURSES_HEADER} aria-label={MY_COURSES_HEADER} className={ICON_LINK}>
                    <BookOpen className="h-4 w-4" />
                </NextLink>
            );
        case "feed":
            return (
                <NextLink href="/dashboard/feed" title="My Feed" aria-label="My Feed" className={ICON_LINK}>
                    <Rss className="h-4 w-4" />
                </NextLink>
            );
        case "calendar":
            return (
                <NextLink href="/dashboard/calendar" title="My Calendar" aria-label="My Calendar" className={ICON_LINK}>
                    <CalendarDays className="h-4 w-4" />
                </NextLink>
            );
        case "notifications":
            return (
                <span className="flex [&>button]:h-[34px] [&>button]:w-[34px] [&>button]:rounded-full">
                    <NotificationsViewer />
                </span>
            );
        default:
            return null;
    }
}

