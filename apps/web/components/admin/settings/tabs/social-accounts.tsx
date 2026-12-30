import React, { useCallback, useContext, useEffect, useState } from "react";
import { useToast } from "@courselit/components-library";
import { FetchBuilder } from "@courselit/utils";
import { Button } from "@components/ui/button";
import { AddressContext } from "@components/contexts";

type Account = { platform: string; label: string; connected: boolean; fields: { key: string; label: string; secret: boolean; value: string; saved: boolean }[] };

/**
 * The account details for the places a blog post can be shared to (Bluesky, Facebook Page, LinkedIn, Instagram). One set for the whole
 * site, shared by every blog. Used by Settings → Social accounts and by the box on a blog's Publish tab.
 * Secrets are kept on the server and never sent back.
 */
export default function SocialAccounts({ onChange }: { onChange?: () => void }) {
    const address = useContext(AddressContext);
    const { toast } = useToast();
    const [accounts, setAccounts] = useState<Account[] | null>(null);
    const [form, setForm] = useState<Record<string, Record<string, string>>>({});

    const call = useCallback(
        async (query: string, variables: Record<string, any> = {}) =>
            new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload({ query, variables })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec(),
        [address?.backend],
    );
    const fail = (err: any) => toast({ title: "Could not do that", description: err.message, variant: "destructive" });

    const load = useCallback(async () => {
        try {
            const r = await call(`query { accounts: getSocialAccounts }`);
            setAccounts(r.accounts);
        } catch (err) {
            fail(err);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [call]);
    useEffect(() => {
        load();
    }, [load]);

    const save = async (platform: string) => {
        try {
            await call(`mutation($p: String!, $c: JSONObject!) { saveSocialAccount(platform: $p, config: $c) }`, { p: platform, c: form[platform] || {} });
            setForm((f) => ({ ...f, [platform]: {} }));
            await load();
            onChange?.();
            toast({ title: "Saved" });
        } catch (err) {
            fail(err);
        }
    };
    const remove = async (platform: string) => {
        if (!confirm("Forget these account details?")) return;
        try {
            await call(`mutation($p: String!) { removeSocialAccount(platform: $p) }`, { p: platform });
            await load();
            onChange?.();
        } catch (err) {
            fail(err);
        }
    };

    return (
        <div data-testid="social-accounts">
            <p className="mt-1 text-sm text-muted-foreground">
                One set for the whole site, used by every blog. Kept on this server and never shown again after saving. Leave a secret box empty to keep what is saved.
            </p>
            {(accounts ?? []).map((acc) => (
                <div key={acc.platform} className="mt-3 rounded border p-3" data-testid={`account-${acc.platform}`}>
                    <div className="font-semibold">{acc.label} {acc.connected ? "· connected" : "· not connected"}</div>
                    {acc.fields.map((f) => (
                        <label key={f.key} className="mt-2 block text-sm">
                            {f.label}
                            <input
                                className="mt-1 w-full rounded border p-1"
                                type={f.secret ? "password" : "text"}
                                autoComplete="off"
                                placeholder={f.secret && f.saved ? "saved" : ""}
                                defaultValue={f.value}
                                name={`${acc.platform}-${f.key}`}
                                onChange={(e) => setForm((s) => ({ ...s, [acc.platform]: { ...s[acc.platform], [f.key]: e.target.value } }))}
                            />
                        </label>
                    ))}
                    <div className="mt-2 flex gap-2">
                        <Button size="sm" onClick={() => save(acc.platform)}>Save</Button>
                        {acc.connected && <Button size="sm" variant="outline" onClick={() => remove(acc.platform)}>Forget</Button>}
                    </div>
                </div>
            ))}
            <div className="mt-4 rounded border border-dashed p-3 text-sm" data-testid="account-manual">
                <div className="font-semibold">Places that cannot be posted to from here</div>
                <p className="mt-1 text-muted-foreground">
                    Substack, Threads, Mastodon and most other places have no way for this site to post for you, so there is nothing to save for them. On a blog&apos;s Publish tab each one
                    gets ready-made words to <b>copy</b> and a button to open the place: paste the words there yourself (for Substack, start a new post or note and paste the link and summary).
                    Instagram is the same when a post has no picture.
                </p>
            </div>
        </div>
    );
}
