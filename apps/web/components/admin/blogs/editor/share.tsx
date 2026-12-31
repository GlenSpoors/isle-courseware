import React, { useCallback, useContext, useEffect, useState } from "react";
import { useToast } from "@courselit/components-library";
import { FetchBuilder } from "@courselit/utils";
import { Button } from "@components/ui/button";
import { AddressContext } from "@components/contexts";
import SocialAccounts from "@components/admin/settings/tabs/social-accounts";

type Auto = { platform: string; label: string; connected: boolean; text: string };
type Manual = { platform: string; label: string; open: string; text: string };
type Share = { id: string; platform: string; status: string; scheduledAt: string; postedAt?: string; url?: string; error?: string };
type Info = {
    brand?: string;
    audience?: string;
    emailSummary?: string;
    published: boolean;
    preview: { title: string; summary: string; link: string; imageUrl: string };
    auto: Auto[];
    manual: Manual[];
    shares: Share[];
    canSetUp: boolean;
};

const when = (d?: string) => (d ? new Date(d).toLocaleString() : "");
const STATUS: Record<string, string> = {
    scheduled: "Waiting for its time",
    posting: "Posting…",
    posted: "Posted",
    failed: "Did not go out",
    cancelled: "Cancelled",
};

/**
 * "Email the brand's contacts": like a Substack notification, an email with the brands, the post's title and picture,
 * a few words and a "Read the post" button, to everyone connected to the ticked brands (each person once, only people
 * subscribed to emails). It is made as a draft broadcast, which opens to check and send.
 */
function BrandEmail({
    id,
    info,
    call,
    fail,
}: {
    id: string;
    info: Info;
    call: (q: string, v?: Record<string, any>) => Promise<any>;
    fail: (e: any) => void;
}) {
    const [brands, setBrands] = useState<string[] | null>(null);
    const [ticked, setTicked] = useState<string[]>(info.brand ? [info.brand] : []);
    const [subject, setSubject] = useState(info.preview.title);
    const [intro, setIntro] = useState(info.emailSummary ?? info.preview.summary);
    const [button, setButton] = useState("Read the post");
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        call(`query { b: getBrandNames }`)
            .then((r) => setBrands(r?.b ?? []))
            .catch(() => setBrands([]));
    }, [call]);
    const make = async () => {
        if (!ticked.length) return fail(new Error("Tick at least one brand"));
        setBusy(true);
        try {
            const r = await call(
                `mutation($id: String!, $b: [String!]!, $s: String, $i: String, $t: String) { sequence: createBrandPostEmail(courseId: $id, brands: $b, subject: $s, intro: $i, button: $t) { sequenceId } }`,
                { id, b: ticked, s: subject, i: intro, t: button },
            );
            if (r?.sequence?.sequenceId) window.open(`/dashboard/mails/broadcast/${r.sequence.sequenceId}`, "_blank");
        } catch (err) {
            fail(err);
        } finally {
            setBusy(false);
        }
    };
    if (brands === null) return null;
    const all = [...brands, ...ticked.filter((t) => !brands.some((b) => b.toLowerCase() === t.toLowerCase()))];
    return (
        <div className="mt-5 rounded border p-3" data-testid="brand-email">
            <h3 className="font-semibold">Email the brand&apos;s contacts</h3>
            <p className="text-sm text-muted-foreground">
                Like a Substack notification: the post&apos;s title, picture, your few words and a button to read it, to
                everyone who bought a product of the ticked brands or has a membership that includes them. Each person
                gets it once, however many of the brands they are connected to, and only people subscribed to emails.
                {info.audience === "members" ? " This post is for members, so only members among them get it." : info.audience === "group" ? " This post is for chosen groups, so only people in those groups get it." : ""} It
                opens as a draft: check who it goes to, then send or schedule it.
            </p>
            {all.length ? (
                <div className="mt-2 flex flex-wrap gap-3">
                    {all.map((b) => (
                        <label key={b} className="flex items-center gap-1 text-sm">
                            <input
                                type="checkbox"
                                checked={ticked.includes(b)}
                                onChange={(e) => setTicked(e.target.checked ? [...ticked, b] : ticked.filter((x) => x !== b))}
                            />
                            {b}
                        </label>
                    ))}
                </div>
            ) : (
                <p className="mt-2 text-sm text-amber-700">No brands yet: give your products a brand first.</p>
            )}
            <label className="mt-2 block text-sm">
                Subject
                <input className="mt-1 w-full rounded border p-1" value={subject} onChange={(e) => setSubject(e.target.value)} />
            </label>
            <label className="mt-2 block text-sm">
                Words under the title and picture
                <textarea className="mt-1 w-full rounded border p-2" rows={4} value={intro} onChange={(e) => setIntro(e.target.value)} />
            </label>
            <label className="mt-2 block text-sm">
                Button
                <input className="mt-1 w-48 rounded border p-1" value={button} onChange={(e) => setButton(e.target.value)} />
            </label>
            <Button className="mt-3" onClick={make} disabled={busy || !info.published || !ticked.length} data-testid="brand-email-make">
                Make the email
            </Button>
        </div>
    );
}

/** The Publish tab's "Share to other places": choose the places, edit the words, send now or at a set time. */
export default function Share({ id }: { id: string }) {
    const address = useContext(AddressContext);
    const { toast } = useToast();
    const [info, setInfo] = useState<Info | null>(null);
    const [picked, setPicked] = useState<Record<string, boolean>>({});
    const [texts, setTexts] = useState<Record<string, string>>({});
    const [later, setLater] = useState(false);
    const [at, setAt] = useState("");
    const [busy, setBusy] = useState(false);

    const call = useCallback(
        async (query: string, variables: Record<string, any> = {}) => {
            const fetch = new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload({ query, variables })
                .setIsGraphQLEndpoint(true)
                .build();
            return fetch.exec();
        },
        [address?.backend],
    );
    const fail = (err: any) => toast({ title: "Could not do that", description: err.message, variant: "destructive" });

    const load = useCallback(async () => {
        try {
            const r = await call(`query($id: String!) { info: getBlogShareInfo(courseId: $id) }`, { id });
            setInfo(r.info);
            setTexts((t) => {
                const next = { ...t };
                for (const a of r.info.auto) if (next[a.platform] === undefined) next[a.platform] = a.text;
                return next;
            });
        } catch (err) {
            fail(err);
        }
    }, [id, call]);
    useEffect(() => {
        if (id && address) load();
    }, [id, address, load]);

    const send = async () => {
        const platforms = Object.keys(picked).filter((p) => picked[p]);
        if (!platforms.length) return toast({ title: "Pick at least one place" });
        if (later && !at) return toast({ title: "Choose the date and time" });
        setBusy(true);
        try {
            await call(
                `mutation($id: String!, $p: [String!]!, $t: JSONObject, $w: String) { shareBlog(courseId: $id, platforms: $p, texts: $t, when: $w) }`,
                { id, p: platforms, t: texts, w: later ? new Date(at).toISOString() : null },
            );
            setPicked({});
            await load();
            toast({ title: later ? "Scheduled" : "Sent: see the list below for how each went" });
        } catch (err) {
            fail(err);
        } finally {
            setBusy(false);
        }
    };
    const act = async (query: string, share: Share) => {
        try {
            await call(query, { id: share.id });
            await load();
        } catch (err) {
            fail(err);
        }
    };
    const copy = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            toast({ title: "Copied: paste it where you are posting" });
        } catch {
            toast({ title: "Could not copy: select the words and copy them yourself", variant: "destructive" });
        }
    };

    if (!info) return null;
    const label = (p: string) => info.auto.find((a) => a.platform === p)?.label ?? p;

    return (
        <div data-testid="share-panel">
            <h2>Share to other places</h2>
            <p className="text-sm text-muted-foreground">
                Each place gets the title, a short piece of the post, the picture and a link back here, never the whole post.
            </p>
            {!info.published && (
                <p className="mt-2 text-sm text-amber-700">Publish the post and list it first: the other places link back to it.</p>
            )}
            <div className="mt-3 flex items-center gap-3">
                {info.preview.imageUrl && <img src={info.preview.imageUrl} alt="" className="h-16 w-16 rounded bg-muted object-contain" />}
                <div className="text-sm">
                    <div className="font-semibold">{info.preview.title}</div>
                    <div className="text-muted-foreground break-all">{info.preview.link}</div>
                </div>
            </div>

            <div className="mt-4 space-y-3">
                {info.auto.map((a) => (
                    <div key={a.platform} className="rounded border p-3">
                        <label className="flex items-center gap-2 font-semibold">
                            <input
                                type="checkbox"
                                disabled={!a.connected}
                                checked={!!picked[a.platform]}
                                onChange={(e) => setPicked({ ...picked, [a.platform]: e.target.checked })}
                                data-testid={`share-${a.platform}`}
                            />
                            {a.label}
                            {!a.connected && <span className="text-xs font-normal text-muted-foreground">not connected{info.canSetUp ? " (set up below)" : " (ask the owner to connect it)"}</span>}
                        </label>
                        {picked[a.platform] && (
                            <textarea
                                className="mt-2 w-full rounded border p-2 text-sm"
                                rows={4}
                                value={texts[a.platform] ?? a.text}
                                onChange={(e) => setTexts({ ...texts, [a.platform]: e.target.value })}
                            />
                        )}
                    </div>
                ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1 text-sm">
                    <input type="radio" checked={!later} onChange={() => setLater(false)} /> Now
                </label>
                <label className="flex items-center gap-1 text-sm">
                    <input type="radio" checked={later} onChange={() => setLater(true)} /> At a set time
                </label>
                {later && <input type="datetime-local" className="rounded border p-1 text-sm" value={at} onChange={(e) => setAt(e.target.value)} />}
                <Button onClick={send} disabled={busy || !info.published || !info.canSetUp} data-testid="share-send">
                    {later ? "Schedule" : "Share now"}
                </Button>
            </div>
            {!info.canSetUp && <p className="mt-1 text-sm text-muted-foreground">Sharing posts to the site's accounts is for people who manage the site's settings.</p>}

            <h3 className="mt-5 font-semibold">Places without a posting service</h3>
            <p className="text-sm text-muted-foreground">Copy the words, open the place, paste and attach the picture.</p>
            <div className="mt-2 space-y-2">
                {info.manual.map((m) => (
                    <div key={m.platform} className="flex flex-wrap items-center gap-2">
                        <span className="w-24 text-sm font-semibold">{m.label}</span>
                        <Button variant="outline" size="sm" onClick={() => copy(m.text)}>Copy the words</Button>
                        {m.open && (
                            <a className="text-sm underline" href={m.open} target="_blank" rel="noreferrer">Open {m.label}</a>
                        )}
                    </div>
                ))}
                {info.preview.imageUrl && (
                    <a className="text-sm underline" href={info.preview.imageUrl} target="_blank" rel="noreferrer" download>The picture to attach</a>
                )}
            </div>

            <BrandEmail id={id} info={info} call={call} fail={fail} />

            {info.shares.length > 0 && (
                <>
                    <h3 className="mt-5 font-semibold">Sent and waiting</h3>
                    <ul className="mt-2 space-y-1 text-sm" data-testid="share-list">
                        {info.shares.map((s) => (
                            <li key={s.id} className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold">{label(s.platform)}</span>
                                <span>{STATUS[s.status] ?? s.status}</span>
                                <span className="text-muted-foreground">{s.status === "posted" ? when(s.postedAt) : when(s.scheduledAt)}</span>
                                {s.url && <a className="underline" href={s.url} target="_blank" rel="noreferrer">See it</a>}
                                {s.error && <span className="text-red-700">{s.error}</span>}
                                {(s.status === "scheduled" || s.status === "failed") && (
                                    <Button variant="outline" size="sm" onClick={() => act(`mutation($id: String!) { cancelShare(id: $id) }`, s)}>Cancel</Button>
                                )}
                                {s.status === "failed" && (
                                    <Button variant="outline" size="sm" onClick={() => act(`mutation($id: String!) { retryShare(id: $id) }`, s)}>Try again</Button>
                                )}
                            </li>
                        ))}
                    </ul>
                </>
            )}

            {info.canSetUp && (
                <details className="mt-5">
                    <summary className="cursor-pointer font-semibold">Account details for these places</summary>
                    <SocialAccounts onChange={load} />
                    <p className="mt-2 text-sm text-muted-foreground">Also in Settings → Social accounts.</p>
                </details>
            )}
        </div>
    );
}
