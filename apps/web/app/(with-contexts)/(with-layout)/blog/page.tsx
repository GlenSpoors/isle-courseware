"use client";

import { Suspense, useCallback, useContext, useEffect, useState } from "react";
import { withHalfPadding } from "@/lib/half-padding";
import { BlogsList } from "./blogs-list";
import { ListAndReader } from "./blog-reader";
import { PAGE_HEADER_ALL_POSTS } from "@ui-config/strings";
import { ThemeContext } from "@components/contexts";
import { Header1, Section } from "@courselit/page-primitives";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { UIConstants } from "@courselit/common-models";
import { checkPermission } from "@courselit/utils";
import { ProfileContext } from "@components/contexts";
import { useRouter, useSearchParams } from "next/navigation";
import { AddressContext } from "@components/contexts";
import { FetchBuilder } from "@courselit/utils";
import { DEFAULT_BLOG_TAGS } from "@/lib/blog-tags";

export default function BlogsPage() {
    const searchParams = useSearchParams();
    const page = parseInt(searchParams?.get("page") || "1");
    const router = useRouter();
    const view = searchParams?.get("view") === "split" ? "split" : "cards";
    const selected = searchParams?.get("post") || undefined;
    const tag = searchParams?.get("tag") || "";
    const address = useContext(AddressContext);
    const [usedTags, setUsedTags] = useState<string[]>([]);
    useEffect(() => {
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({ query: `query { t: getBlogTags }` })
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((r) => setUsedTags(r.t || []))
            .catch(() => setUsedTags([]));
    }, [address.backend]);
    const allTags = DEFAULT_BLOG_TAGS.concat(usedTags.filter((t) => !DEFAULT_BLOG_TAGS.some((d) => d.toLowerCase() === t.toLowerCase())));
    const withTag = (extra: string) => `${extra}${tag ? `${extra.includes("?") ? "&" : "?"}tag=${encodeURIComponent(tag)}` : ""}`;
    const { theme } = useContext(ThemeContext);
    const { profile } = useContext(ProfileContext);
    // People who write posts get the way in right here.
    const writer = checkPermission(profile?.permissions || [], [
        UIConstants.permissions.manageCourse,
        UIConstants.permissions.manageAnyCourse,
    ]);

    const handlePageChange = useCallback(
        (value: number) => {
            router.push(`/blog?page=${value}${tag ? `&tag=${encodeURIComponent(tag)}` : ""}`);
        },
        [router, tag],
    );

    return (
        <Section theme={withHalfPadding(theme.theme)}>
            <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Header1 theme={theme.theme}>
                        {PAGE_HEADER_ALL_POSTS}
                    </Header1>
                    {writer && (
                        <div className="flex gap-2">
                            <Link
                                href="/dashboard/blog/new"
                                className="flex h-8 items-center gap-1 rounded border border-black bg-white px-2 text-xs text-black hover:bg-neutral-200"
                            >
                                <PenLine className="h-4 w-4" />
                                Write a post
                            </Link>
                            <Link
                                href="/dashboard/blogs"
                                className="flex h-8 items-center rounded border border-black bg-white px-2 text-xs text-black hover:bg-neutral-200"
                            >
                                Manage posts
                            </Link>
                        </div>
                    )}
                </div>
                <div className="flex flex-wrap gap-1 text-sm" role="group" aria-label="How to see the posts">
                    {([["cards", "Cards"], ["split", "List and reader"]] as const).map(([k, label]) => (
                        <Link
                            key={k}
                            href={withTag(k === "cards" ? "/blog" : `/blog?view=${k}`)}
                            scroll={false}
                            aria-current={view === k ? "true" : undefined}
                            data-testid={`blog-view-${k}`}
                            className={`rounded border px-2 py-1 ${view === k ? "bg-foreground text-background" : "hover:bg-foreground/10"}`}
                        >
                            {label}
                        </Link>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-1 text-sm" role="group" aria-label="Filter by tag" data-testid="blog-tags">
                    {[{ value: "", label: "All" }, ...allTags.map((t) => ({ value: t, label: t }))].map((t) => (
                        <Link
                            key={t.value || "all"}
                            href={`/blog?${view !== "cards" ? `view=${view}&` : ""}${t.value ? `tag=${encodeURIComponent(t.value)}` : ""}`.replace(/[?&]$/, "")}
                            scroll={false}
                            aria-current={tag === t.value ? "true" : undefined}
                            data-testid="blog-tag"
                            className={`rounded-full border px-2.5 py-0.5 ${tag === t.value ? "bg-foreground text-background" : "hover:bg-foreground/10"}`}
                        >
                            {t.label}
                        </Link>
                    ))}
                </div>
                <Suspense fallback={<div>Loading...</div>}>
                    {view === "cards" && <BlogsList key={tag} tag={tag} page={page} onPageChange={handlePageChange} />}
                    {view === "split" && (
                        <ListAndReader
                            key={tag}
                            tag={tag}
                            selected={selected}
                            onSelect={(id) => router.replace(`/blog?view=split&post=${id}${tag ? `&tag=${encodeURIComponent(tag)}` : ""}`, { scroll: false })}
                        />
                    )}
                </Suspense>
            </div>
        </Section>
    );
}
