"use client";

import { use, useContext, useEffect, useState } from "react";
import { AddressContext } from "@components/contexts";
import { FetchBuilder } from "@courselit/utils";
import NextLink from "next/link";

interface PolicyPage {
    key: string;
    title: string;
    body: string;
}

/** The academic policy pages of a course, if its owner has switched them on. */
export default function CoursePoliciesPage(props: {
    params: Promise<{ slug: string; id: string }>;
}) {
    const { slug, id } = use(props.params);
    const address = useContext(AddressContext);
    const [pages, setPages] = useState<PolicyPage[]>([]);
    const [enabled, setEnabled] = useState(true);
    const [loaded, setLoaded] = useState(false);
    const [open, setOpen] = useState<string | null>(null);

    useEffect(() => {
        (async () => {
            try {
                const response = await new FetchBuilder()
                    .setUrl(`${address.backend}/api/graph`)
                    .setPayload({
                        query: `query ($c: String!) { p: getCoursePolicies(courseId: $c) }`,
                        variables: { c: id },
                    })
                    .setIsGraphQLEndpoint(true)
                    .build()
                    .exec();
                setEnabled(!!response.p?.enabled || !!response.p?.canEdit);
                setPages(response.p?.pages ?? []);
                setOpen(response.p?.pages?.[0]?.key ?? null);
            } catch {
                setPages([]);
            } finally {
                setLoaded(true);
            }
        })();
    }, [address.backend, id]);

    return (
        <div className="mx-auto w-full max-w-3xl">
            <p className="mb-1 text-sm">
                <NextLink className="underline" href={`/course/${slug}/${id}`}>
                    ← Back to the course
                </NextLink>
            </p>
            <h1 className="mb-3 text-3xl font-semibold">Academic policies</h1>
            {loaded && (!enabled || pages.length === 0) && (
                <p className="text-sm text-muted-foreground">
                    There are no academic policies for this course.
                </p>
            )}
            <div className="space-y-2">
                {pages.map((page) => (
                    <section
                        key={page.key}
                        className="rounded-md border border-black"
                    >
                        <button
                            type="button"
                            className="flex w-full items-center justify-between p-3 text-left font-semibold"
                            aria-expanded={open === page.key}
                            onClick={() =>
                                setOpen(open === page.key ? null : page.key)
                            }
                        >
                            {page.title}
                            <span aria-hidden>{open === page.key ? "−" : "+"}</span>
                        </button>
                        {open === page.key && (
                            <div className="space-y-3 border-t border-black p-3 text-sm">
                                {page.body
                                    .split(/\n{2,}/)
                                    .map((para, index) => (
                                        <p
                                            key={index}
                                            className="whitespace-pre-wrap"
                                        >
                                            {para}
                                        </p>
                                    ))}
                            </div>
                        )}
                    </section>
                ))}
            </div>
        </div>
    );
}
