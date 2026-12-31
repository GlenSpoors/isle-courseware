"use client";

import { useState } from "react";
import { FetchBuilder } from "@courselit/utils";

/**
 * Shown under the intro of a limited post. "subscribers": subscribe free (name + email) or sign in; "members": sign in
 * or see the memberships. Nothing is unlocked here: the server only sends the full text to people who may read it.
 */
export default function BlogGate({ audience, backend, returnTo }: { audience: string; backend: string; returnTo: string }) {
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
    const [message, setMessage] = useState("");
    const signIn = `/login?redirect=${encodeURIComponent(returnTo)}`;

    const subscribe = async (e: React.FormEvent) => {
        e.preventDefault();
        setState("busy");
        try {
            const r = await new FetchBuilder()
                .setUrl(`${backend}/api/graph`)
                .setPayload({
                    query: `mutation ($n: String!, $e: String!) { ok: createSubscription(name: $n, email: $e) }`,
                    variables: { n: name, e: email },
                })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec();
            if (r?.ok) {
                setState("done");
                setMessage("You are subscribed. Now sign in with the same email address (we send you a code) and this post opens.");
            } else {
                setState("error");
                setMessage("Could not subscribe that address. Try again, or sign in if you already have an account.");
            }
        } catch (err: any) {
            setState("error");
            setMessage(err.message);
        }
    };

    return (
        <div className="mt-4 rounded-md border p-4" data-testid="blog-gate">
            {audience === "members" || audience === "group" ? (
                <>
                    <p className="font-semibold">{audience === "group" ? "The rest of this post is for some members only." : "The rest of this post is for members."}</p>
                    <p className="mt-1 text-sm">
                        Already a member? <a className="underline" href={signIn}>Sign in</a> to read it. Otherwise see the <a className="underline" href="/products">memberships</a>.
                    </p>
                </>
            ) : (
                <>
                    <p className="font-semibold">The rest of this post is for subscribers. It is free.</p>
                    <p className="mt-1 text-sm">
                        Already subscribed? <a className="underline" href={signIn}>Sign in</a> to read it.
                    </p>
                    {state === "done" ? (
                        <p className="mt-2 text-sm font-medium" role="status">{message}</p>
                    ) : (
                        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={subscribe}>
                            <label className="text-sm">
                                Name
                                <input className="mt-1 block rounded border p-2" value={name} onChange={(e) => setName(e.target.value)} required />
                            </label>
                            <label className="text-sm">
                                Email
                                <input className="mt-1 block rounded border p-2" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                            </label>
                            <button type="submit" disabled={state === "busy"} className="rounded bg-black px-3 py-2 text-sm text-white">
                                Subscribe free
                            </button>
                            {state === "error" && <p className="w-full text-sm text-red-700" role="alert">{message}</p>}
                        </form>
                    )}
                </>
            )}
        </div>
    );
}
