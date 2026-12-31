import React, { FormEvent, useContext, useEffect, useState } from "react";
import { useToast } from "@courselit/components-library";
import { Button } from "@components/ui/button";
import useCourse from "./course-hook";
import { capitalize, FetchBuilder } from "@courselit/utils";
import {
    BTN_PUBLISH,
    BTN_UNPUBLISH,
    TOAST_TITLE_ERROR,
    PUBLISH_TAB_STATUS_SUBTITLE,
    PUBLISH_TAB_STATUS_TITLE,
    PUBLISH_TAB_VISIBILITY_SUBTITLE,
    PUBLISH_TAB_VISIBILITY_TITLE,
} from "@/ui-config/strings";
import { AddressContext } from "@components/contexts";
import LoadingScreen from "@components/admin/loading-screen";
import Share from "./share";
import { useCommunities } from "@/hooks/use-communities";

interface PublishProps {
    id: string;
}

export default function Publish({ id }: PublishProps) {
    const address = useContext(AddressContext);
    let course = useCourse(id);
    const [published, setPublished] = useState(course?.published);
    const [privacy, setPrivacy] = useState(course?.privacy);
    const [audienceNow, setAudienceNow] = useState(course?.audience || "public");
    const [groupsNow, setGroupsNow] = useState<string[]>(course?.audienceGroups || []);
    const { communities } = useCommunities(1, 1000);
    const [loading, setLoading] = useState(false);
    const { toast } = useToast();

    useEffect(() => {
        if (course) {
            setPublished(course.published);
            setPrivacy(course.privacy);
            setAudienceNow(course.audience || "public");
            setGroupsNow(course.audienceGroups || []);
        }
    }, [course]);

    const updatePublishingDetails = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
    };

    const togglePublishedStatus = async () => {
        const query = `
            mutation {
                course: updateCourse(courseData: {
                id: "${course!.courseId}"
                published: ${!published}
                }) {
                courseId,
                published
                }
            }
        `;
        const response = await saveSettings(query);
        setPublished(response.published);
    };

    const toggleVisibility = async () => {
        const query = `
            mutation {
                course: updateCourse(courseData: {
                    id: "${course!.courseId}"
                    privacy: ${privacy === "UNLISTED" ? "PUBLIC" : "UNLISTED"}
                }) {
                    courseId,
                    privacy 
                }
            }
        `;
        const response = await saveSettings(query);
        setPrivacy(response.privacy);
    };

    const saveSettings = async (mutation: string) => {
        const fetch = new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload(mutation)
            .setIsGraphQLEndpoint(true)
            .build();
        try {
            setLoading(true);
            const response = await fetch.exec();
            if (response.course) {
                return response.course;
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

    if (!course) {
        return <LoadingScreen />;
    }

    const isListed = privacy !== "UNLISTED";
    const AUDIENCES: [string, string, string][] = [
        ["public", "Everyone", "Anyone can read the whole post."],
        ["subscribers", "Subscribers", "Free: anyone with an account (including newsletter subscribers) reads it all; everyone else sees the intro and a subscribe box."],
        ["members", "Members", "Only people with a paid membership read it all; everyone else sees the intro."],
        ["group", "Chosen groups", "Only people with one of the memberships ticked below read it all; everyone else sees the intro."],
    ];
    const setGroups = async (ids: string[]) => {
        const before = groupsNow;
        setGroupsNow(ids); // shown at once, put back if it could not be saved
        const response = await saveSettings(`
            mutation {
                course: updateCourse(courseData: {
                    id: "${course!.courseId}"
                    audienceGroups: ${JSON.stringify(ids)}
                }) {
                    courseId,
                    audienceGroups
                }
            }
        `);
        setGroupsNow(response ? response.audienceGroups || [] : before);
    };
    const setAudience = async (value: string) => {
        const query = `
            mutation {
                course: updateCourse(courseData: {
                    id: "${course!.courseId}"
                    audience: "${value}"
                }) {
                    courseId,
                    audience
                }
            }
        `;
        const response = await saveSettings(query);
        if (response) setAudienceNow(response.audience || "public");
    };
    return (
        <div className="flex flex-col gap-6">
            <p className="text-sm text-muted-foreground">
                These two settings take effect straight away. There is no Save
                for them.
            </p>
            <div className="flex justify-between items-center gap-4">
                <div>
                    <h2>{PUBLISH_TAB_STATUS_TITLE}</h2>
                    <p className="mt-1">
                        Now:{" "}
                        <span
                            className={
                                published
                                    ? "font-semibold text-green-700"
                                    : "font-semibold text-amber-700"
                            }
                        >
                            {published
                                ? "Published (visitors can read it)"
                                : "Draft (only you can see it)"}
                        </span>
                    </p>
                </div>
                <Button
                    onClick={togglePublishedStatus}
                    variant={published ? "outline" : "default"}
                    className={
                        published
                            ? ""
                            : "bg-green-700 hover:bg-green-800 text-white"
                    }
                    disabled={loading}
                >
                    {published ? "Take it offline (unpublish)" : "Publish it now"}
                </Button>
            </div>
            <div className="flex justify-between items-center gap-4">
                <div>
                    <h2>{PUBLISH_TAB_VISIBILITY_TITLE}</h2>
                    <p className="mt-1">
                        Now:{" "}
                        <span className="font-semibold">
                            {isListed
                                ? "Listed (shown on the Blog page, and on your website if it shows this blog)"
                                : "Unlisted (only people with the link)"}
                        </span>
                    </p>
                </div>
                <Button
                    onClick={toggleVisibility}
                    variant="outline"
                    disabled={loading}
                >
                    {isListed ? "Make it unlisted" : "Make it listed"}
                </Button>
            </div>
            <div>
                <h2>Who can read it</h2>
                <p className="mt-1">
                    Now:{" "}
                    <span className="font-semibold" data-testid="audience-now">
                        {AUDIENCES.find((a) => a[0] === audienceNow)?.[1] ?? "Everyone"}
                    </span>
                </p>
                <p className="text-sm text-muted-foreground">
                    {AUDIENCES.find((a) => a[0] === audienceNow)?.[2]} When you email the post, it goes to the same people.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                    {AUDIENCES.filter((a) => a[0] !== audienceNow).map((a) => (
                        <Button key={a[0]} variant="outline" disabled={loading} onClick={() => setAudience(a[0])}>
                            Change to {a[1].toLowerCase()}
                        </Button>
                    ))}
                </div>
                {audienceNow === "group" && (
                    <fieldset className="mt-3 rounded-md border p-3" data-testid="audience-groups">
                        <legend className="px-1 text-sm font-semibold">Which groups</legend>
                        {communities.map((c) => (
                            <label key={c.communityId} className="flex items-center gap-2 text-sm">
                                <input
                                    type="checkbox"
                                    disabled={loading}
                                    checked={groupsNow.includes(c.communityId)}
                                    onChange={(e) => setGroups(e.target.checked ? [...groupsNow, c.communityId] : groupsNow.filter((id) => id !== c.communityId))}
                                />
                                {c.name}
                            </label>
                        ))}
                        {!communities.length && <p className="text-sm">There are no memberships yet. Make one first (Memberships).</p>}
                        {!!communities.length && !groupsNow.length && <p className="text-sm text-amber-700">Nothing is ticked, so only you and the other writers can read it.</p>}
                    </fieldset>
                )}
            </div>
            <Share id={course.courseId as string} />
        </div>
    );
}
