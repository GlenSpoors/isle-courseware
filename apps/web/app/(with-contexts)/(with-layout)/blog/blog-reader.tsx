"use client";

import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Caption, Header1, Header2, Text2 } from "@courselit/page-primitives";
import { FetchBuilder } from "@courselit/utils";
import { Constants } from "@courselit/common-models";
import { AddressContext, ThemeContext } from "@components/contexts";
import { useProducts } from "@/hooks/use-products";
import { formattedLocaleDate } from "@ui-lib/utils";
import ClientSideTextRenderer from "./[slug]/[id]/client-side-text-renderer";
import BlogGate from "./[slug]/[id]/blog-gate";

type Post = {
    title: string;
    description?: string;
    slug: string;
    courseId: string;
    audience?: string;
    gated?: boolean;
    updatedAt: string;
    featuredImage?: { file?: string; caption?: string } | null;
    user?: { name?: string } | null;
};

const QUERY = `
    query ($id: String!) {
        course: getCourse(id: $id) {
            title description audience gated slug courseId updatedAt
            featuredImage { file caption }
            user { name }
        }
    }`;

function usePost(id: string | undefined) {
    const address = useContext(AddressContext);
    const [post, setPost] = useState<Post | null>(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (!id) return;
        let live = true;
        setPost(null);
        setFailed(false);
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({ query: QUERY, variables: { id } })
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((r) => live && (r.course ? setPost(r.course) : setFailed(true)))
            .catch(() => live && setFailed(true));
        return () => {
            live = false;
        };
    }, [id, address.backend]);
    return { post, failed };
}

/** One whole post: title, writer, date, picture, text (and the sign-in or subscribe note under a limited one). */
function PostView({ id, headingLevel = 1 }: { id: string; headingLevel?: 1 | 2 }) {
    const address = useContext(AddressContext);
    const { theme: ui } = useContext(ThemeContext);
    const theme = ui.theme;
    const { post, failed } = usePost(id);
    const Heading = headingLevel === 1 ? Header1 : Header2;
    if (failed) return <Text2 theme={theme}>This post could not be loaded.</Text2>;
    if (!post) return <Caption theme={theme}>Loading…</Caption>;
    return (
        <article className="flex w-full min-w-0 flex-col gap-3" data-testid="blog-post">
            <Heading theme={theme}>
                <Link href={`/blog/${post.slug}/${post.courseId}`}>{post.title}</Link>
            </Heading>
            <Caption theme={theme}>
                {post.user?.name ? `${post.user.name} · ` : ""}
                {formattedLocaleDate(post.updatedAt, "long")}
            </Caption>
            {post.description && <ClientSideTextRenderer json={JSON.parse(post.description)} theme={theme} />}
            {post.gated && (
                <BlogGate
                    audience={post.audience || "subscribers"}
                    backend={address.backend}
                    returnTo={`/blog/${post.slug}/${post.courseId}`}
                />
            )}
        </article>
    );
}

const filters = [Constants.CourseType.BLOG.toUpperCase()];

/** "List and reader": every post's title down the left, the chosen post in whole on the right (newest to start). */
export function ListAndReader({ selected, onSelect, tag = "" }: { selected?: string; onSelect: (id: string) => void; tag?: string }) {
    const { theme: ui } = useContext(ThemeContext);
    const { products, loading } = useProducts(1, 50, filters, true, "", "", tag ? [tag] : []);
    const current = useMemo(() => selected || products[0]?.courseId, [selected, products]);
    const choose = useCallback((id: string) => onSelect(id), [onSelect]);
    return (
        <div className="grid gap-6 md:grid-cols-[260px_minmax(0,1fr)]" data-testid="blog-split">
            <nav aria-label="All posts" className="md:sticky md:top-4 md:max-h-[80vh] md:self-start md:overflow-y-auto">
                <ul className="flex flex-col gap-1">
                    {products.map((p) => (
                        <li key={p.courseId}>
                            <button
                                type="button"
                                onClick={() => choose(p.courseId)}
                                aria-current={p.courseId === current ? "true" : undefined}
                                className={`w-full rounded px-2 py-1.5 text-left text-sm hover:bg-foreground/10 ${
                                    p.courseId === current ? "bg-foreground/10 font-semibold" : ""
                                }`}
                                data-testid="blog-split-item"
                            >
                                {p.title}
                            </button>
                        </li>
                    ))}
                </ul>
                {loading && <Caption theme={ui.theme}>Loading…</Caption>}
            </nav>
            <div className="min-w-0">{current ? <PostView id={current} /> : null}</div>
        </div>
    );
}
