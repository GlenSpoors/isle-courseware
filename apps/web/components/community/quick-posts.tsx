"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useMediaLit, useToast } from "@courselit/components-library";
import { FetchBuilder } from "@courselit/utils";
import { AddressContext } from "@components/contexts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formattedLocaleDate } from "@ui-lib/utils";

type QMedia = { kind: "image" | "audio" | "video"; url: string; thumbnail?: string; name?: string };
type QPost = {
    postId: string;
    userId: string;
    author: { name: string; avatar?: { file?: string; thumbnail?: string } | null };
    text: string;
    media: QMedia[];
    createdAt: string;
    canDelete: boolean;
};

type FeedBlog = { courseId: string; title: string; summary: string; image: string; link: string; createdAt: string };
type Show = "all" | "blogs" | "short";

const PER_PAGE = 10;
const MAX_TEXT = 1000;
const MAX_FILES = 4;

/** Short posts: a few words and up to four pictures, sounds or videos, shown above the community posts in the Feed. */
export default function QuickPosts({ userId }: { userId?: string }) {
    const address = useContext(AddressContext);
    const { toast } = useToast();
    const [posts, setPosts] = useState<QPost[]>([]);
    const [more, setMore] = useState(false);
    const [text, setText] = useState("");
    const [files, setFiles] = useState<File[]>([]);
    const [blogs, setBlogs] = useState<FeedBlog[]>([]);
    const [show, setShow] = useState<Show>("all");
    const [busy, setBusy] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    const { uploadFile } = useMediaLit({ signatureEndpoint: `${address.backend}/api/media/presigned`, access: "public" });

    const call = useCallback(
        async (query: string, variables: Record<string, any> = {}) =>
            new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload({ query, variables })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec(),
        [address.backend],
    );

    const load = useCallback(
        async (page: number) => {
            try {
                const r = await call(`query($p: Int, $l: Int, $u: String) { posts: getQuickPosts(page: $p, limit: $l, userId: $u) }`, { p: page, l: PER_PAGE, u: userId });
                setPosts((old) => (page === 1 ? r.posts : [...old, ...r.posts]));
                setMore(r.posts.length === PER_PAGE);
            } catch {
                /* the Feed still shows the rest */
            }
        },
        [call, userId],
    );
    useEffect(() => {
        load(1);
    }, [load]);
    useEffect(() => {
        if (userId) return;
        call(`query { blogs: getFeedBlogs(limit: 30) }`)
            .then((r) => setBlogs(r.blogs ?? []))
            .catch(() => {
                /* the Feed still shows the short posts */
            });
    }, [call, userId]);

    const pick = (list: FileList | null) => {
        const ok = Array.from(list ?? []).filter((f) => /^(image|audio|video)\//.test(f.type));
        if (ok.length < (list?.length ?? 0)) toast({ title: "Only pictures, sounds and videos can be added." });
        setFiles((f) => [...f, ...ok].slice(0, MAX_FILES));
        if (input.current) input.current.value = "";
    };

    const post = async () => {
        if (!text.trim() && !files.length) return;
        setBusy(true);
        try {
            const media: any[] = [];
            for (const f of files) media.push(await uploadFile(f));
            const r = await call(`mutation($t: String, $m: [JSONObject]) { post: createQuickPost(text: $t, media: $m) }`, { t: text, m: media });
            setPosts((old) => [r.post, ...old]);
            setText("");
            setFiles([]);
        } catch (err: any) {
            toast({ title: "Could not post", description: err.message, variant: "destructive" });
        } finally {
            setBusy(false);
        }
    };

    const remove = async (p: QPost) => {
        if (!confirm("Delete this post?")) return;
        try {
            await call(`mutation($id: String!) { deleteQuickPost(postId: $id) }`, { id: p.postId });
            setPosts((old) => old.filter((x) => x.postId !== p.postId));
        } catch (err: any) {
            toast({ title: "Could not delete", description: err.message, variant: "destructive" });
        }
    };

    // Blogs and short posts together, newest first. While older short posts are still to be loaded, only blogs
    // newer than the oldest one shown are mixed in, so nothing appears out of order.
    const oldest = posts.length && more ? new Date(posts[posts.length - 1].createdAt).getTime() : 0;
    const items: { at: number; post?: QPost; blog?: FeedBlog }[] = [
        ...(show === "blogs" ? [] : posts.map((post) => ({ at: new Date(post.createdAt).getTime(), post }))),
        ...(show === "short" || userId ? [] : blogs.map((blog) => ({ at: new Date(blog.createdAt).getTime(), blog })).filter((b) => show === "blogs" || b.at >= oldest)),
    ].sort((a, z) => z.at - a.at);

    return (
        <div className="mb-6 space-y-3" data-testid="quick-posts">
            {!userId && (
                <Card>
                    <CardContent className="space-y-2 pt-4">
                        <textarea
                            className="w-full rounded border p-2 text-sm"
                            rows={2}
                            maxLength={MAX_TEXT}
                            placeholder="Share something short…"
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            aria-label="Short post"
                        />
                        {files.length > 0 && (
                            <ul className="flex flex-wrap gap-2 text-xs">
                                {files.map((f, i) => (
                                    <li key={i} className="flex items-center gap-1 rounded bg-muted px-2 py-1">
                                        {f.name}
                                        <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="flex items-center gap-2">
                            <input ref={input} type="file" multiple accept="image/*,audio/*,video/*" className="hidden" onChange={(e) => pick(e.target.files)} data-testid="quick-file" />
                            <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={busy || files.length >= MAX_FILES}>
                                Add picture, sound or video
                            </Button>
                            <span className="flex-1" />
                            <Button type="button" size="sm" onClick={post} disabled={busy || (!text.trim() && !files.length)}>
                                {busy ? "Posting…" : "Post"}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}
            {!userId && blogs.length > 0 && (
                <div className="flex gap-2 text-sm" role="group" aria-label="Show">
                    {([["all", "All"], ["blogs", "Blogs"], ["short", "Short posts"]] as [Show, string][]).map(([k, label]) => (
                        <Button key={k} type="button" size="sm" variant={show === k ? "default" : "outline"} onClick={() => setShow(k)} data-testid={`feed-show-${k}`}>
                            {label}
                        </Button>
                    ))}
                </div>
            )}
            {items.map((it) => it.blog ? (
                <Card key={"b" + it.blog.courseId} data-testid="feed-blog">
                    <CardContent className="space-y-2 pt-4">
                        <div className="flex items-center gap-2 text-sm">
                            <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold">Blog</span>
                            <span className="text-muted-foreground">{formattedLocaleDate(it.blog.createdAt)}</span>
                        </div>
                        <a href={it.blog.link} className="block text-lg font-semibold underline">{it.blog.title}</a>
                        {it.blog.summary && <p className="break-words">{it.blog.summary}</p>}
                        {it.blog.image && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={it.blog.image} alt="" className="max-h-72 max-w-full rounded object-contain" />
                        )}
                        <a href={it.blog.link} className="text-sm underline">Read the post</a>
                    </CardContent>
                </Card>
            ) : it.post && (
                (p => <Card key={p.postId} data-testid="quick-post">
                    <CardContent className="space-y-2 pt-4">
                        <div className="flex items-center gap-2 text-sm">
                            <span className="font-semibold">{p.author.name}</span>
                            <span className="text-muted-foreground">{formattedLocaleDate(p.createdAt)}</span>
                            <span className="flex-1" />
                            {p.canDelete && (
                                <button type="button" className="text-xs text-muted-foreground underline" onClick={() => remove(p)}>
                                    Delete
                                </button>
                            )}
                        </div>
                        {p.text && <p className="whitespace-pre-wrap break-words">{p.text}</p>}
                        <div className="flex flex-wrap gap-2">
                            {p.media.map((m, i) =>
                                m.kind === "image" ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img key={i} src={m.url} alt={m.name || "Picture"} className="max-h-72 max-w-full rounded object-contain" />
                                ) : m.kind === "video" ? (
                                    <video key={i} src={m.url} poster={m.thumbnail} controls controlsList="nodownload" className="max-h-72 max-w-full rounded" />
                                ) : (
                                    <audio key={i} src={m.url} controls controlsList="nodownload" className="w-full max-w-md" />
                                ),
                            )}
                        </div>
                    </CardContent>
                </Card>)(it.post)
            ))}
            {more && show !== "blogs" && (
                <Button variant="outline" size="sm" onClick={() => load(Math.floor(posts.length / PER_PAGE) + 1)}>
                    Show older posts
                </Button>
            )}
        </div>
    );
}
