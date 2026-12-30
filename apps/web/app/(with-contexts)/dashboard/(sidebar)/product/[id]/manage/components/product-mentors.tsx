"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR } from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";

interface Mentor {
    userId: string;
    name: string;
    email: string;
}

/**
 * The people who give feedback on this course's activities. They need to have signed in
 * to Isle Courseware once; they see submissions from the course page, not the dashboard.
 */
export default function ProductMentors({ product }: { product: any }) {
    const fetch = useGraphQLFetch();
    const { toast } = useToast();
    const [mentors, setMentors] = useState<Mentor[]>([]);
    const [email, setEmail] = useState("");

    const run = useCallback(
        async (query: string, variables: Record<string, unknown>) => {
            try {
                const response = await fetch
                    .setPayload({ query, variables })
                    .build()
                    .exec();
                return response.m as Mentor[];
            } catch (err: any) {
                toast({
                    title: TOAST_TITLE_ERROR,
                    description: err.message,
                    variant: "destructive",
                });
                return null;
            }
        },
        [fetch, toast],
    );

    useEffect(() => {
        if (!product?.courseId) return;
        void run(`query ($c: String!) { m: getCourseMentors(courseId: $c) }`, {
            c: product.courseId,
        }).then((list) => list && setMentors(list));
    }, [product?.courseId, run]);

    const add = async () => {
        const list = await run(
            `mutation ($c: String!, $e: String!) { m: addCourseMentor(courseId: $c, email: $e) }`,
            { c: product.courseId, e: email },
        );
        if (list) {
            setMentors(list);
            setEmail("");
        }
    };

    const remove = async (userId: string) => {
        const list = await run(
            `mutation ($c: String!, $u: String!) { m: removeCourseMentor(courseId: $c, userId: $u) }`,
            { c: product.courseId, u: userId },
        );
        if (list) setMentors(list);
    };

    return (
        <div className="space-y-4" data-testid="mentors-card">
            <h2 className="text-base font-semibold">Mentors</h2>
            <p className="text-sm text-muted-foreground">
                Mentors can see what students hand in on this course&apos;s
                activities and reply with feedback. Add someone by the email
                address they sign in with; they need to have signed in to this
                site once.
            </p>
            {mentors.length === 0 ? (
                <p className="text-sm text-muted-foreground">No mentors yet.</p>
            ) : (
                <ul className="space-y-2">
                    {mentors.map((mentor) => (
                        <li
                            key={mentor.userId}
                            className="flex items-center justify-between rounded-md border p-2 text-sm"
                        >
                            <span>
                                {mentor.name || mentor.email}
                                {mentor.name && (
                                    <span className="ml-2 text-muted-foreground">
                                        {mentor.email}
                                    </span>
                                )}
                            </span>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Remove ${mentor.email}`}
                                onClick={() => remove(mentor.userId)}
                            >
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
            <form
                className="flex gap-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (email.trim()) void add();
                }}
            >
                <Input
                    type="email"
                    aria-label="Mentor's email"
                    placeholder="name@example.com"
                    className="max-w-xs"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                />
                <Button type="submit" disabled={!email.trim()}>
                    Add mentor
                </Button>
            </form>
            <Separator />
        </div>
    );
}
