"use client";

import { use, useContext } from "react";
import { LessonViewer } from "@components/public/lesson-viewer";
import { AddressContext, ProfileContext } from "@components/contexts";

/** One item of an album, a book, a game…: shown by the same viewer as a lesson. */
export default function ItemPage(props: { params: Promise<{ slug: string; id: string; item: string }> }) {
    const { slug, id, item } = use(props.params);
    const { profile, setProfile } = useContext(ProfileContext);
    const address = useContext(AddressContext);
    return <LessonViewer lessonId={item} slug={slug} profile={profile} setProfile={setProfile} address={address} productId={id} />;
}
