"use client";

import { useCallback, useContext, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import DashboardContent from "@components/admin/dashboard-content";
import useProduct from "@/hooks/use-product";
import { AddressContext } from "@components/contexts";
import { truncate } from "@ui-lib/utils";
import { UIConstants } from "@courselit/common-models";
import { useToast } from "@courselit/components-library";
import { FetchBuilder } from "@courselit/utils";
import {
    MANAGE_COURSES_PAGE_HEADING,
    TOAST_TITLE_ERROR,
} from "@ui-config/strings";

const { permissions } = UIConstants;

interface PolicyPage {
    key: string;
    title: string;
    body: string;
    visible: boolean;
}

const smallButton =
    "rounded-md border border-black bg-white px-2 py-1 text-xs text-black hover:bg-neutral-200";

/**
 * Academic policy pages for a course (assessment, appeals…). Switched off by default; a
 * course that isn't accredited leaves them off and students never see them.
 */
export default function PoliciesPage() {
    const params = useParams();
    const productId = params.id as string;
    const address = useContext(AddressContext);
    const { product } = useProduct(productId);
    const { toast } = useToast();
    const [enabled, setEnabled] = useState(false);
    const [pages, setPages] = useState<PolicyPage[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [dirty, setDirty] = useState(false);

    const graph = useCallback(
        (payload: any) =>
            new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload(payload)
                .setIsGraphQLEndpoint(true)
                .build()
                .exec(),
        [address.backend],
    );

    const fail = useCallback(
        (err: any) =>
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            }),
        [toast],
    );

    useEffect(() => {
        (async () => {
            try {
                const response = await graph({
                    query: `query ($c: String!) { p: getCoursePolicies(courseId: $c) }`,
                    variables: { c: productId },
                });
                setEnabled(!!response.p?.enabled);
                setPages(response.p?.pages ?? []);
            } catch (err: any) {
                fail(err);
            } finally {
                setLoaded(true);
            }
        })();
    }, [graph, productId, fail]);

    const change = (index: number, fields: Partial<PolicyPage>) => {
        setPages((list) =>
            list.map((p, i) => (i === index ? { ...p, ...fields } : p)),
        );
        setDirty(true);
    };

    const save = async () => {
        try {
            const response = await graph({
                query: `mutation ($c: String!, $e: Boolean!, $p: String!) { r: saveCoursePolicies(courseId: $c, enabled: $e, pages: $p) }`,
                variables: {
                    c: productId,
                    e: enabled,
                    p: JSON.stringify(pages),
                },
            });
            setPages(response.r?.pages ?? pages);
            setDirty(false);
            toast({ title: "Saved" });
        } catch (err: any) {
            fail(err);
        }
    };

    return (
        <DashboardContent
            breadcrumbs={[
                {
                    label: MANAGE_COURSES_PAGE_HEADING,
                    href: "/dashboard/products",
                },
                {
                    label: product
                        ? truncate(product.title || "", 20) || "..."
                        : "...",
                    href: `/dashboard/product/${productId}`,
                },
                { label: "Academic policies", href: "#" },
            ]}
            permissions={[permissions.manageAnyCourse, permissions.manageCourse]}
        >
            <p className="text-sm text-muted-foreground">{product?.title}</p>
            <h1 className="mb-2 text-3xl font-semibold tracking-tight">
                Academic policies
            </h1>
            <label className="mb-2 flex items-center gap-2 text-sm">
                <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => {
                        setEnabled(e.target.checked);
                        setDirty(true);
                    }}
                />
                Show these pages to students of this course
            </label>
            <p className="mb-4 max-w-2xl text-xs text-muted-foreground">
                Off by default, and students see nothing about them while it is
                off. These are starting templates, not legal or regulatory
                advice: fill in every [square bracket] and have the wording
                checked against your accreditor&apos;s requirements before
                relying on it. A page can also be hidden on its own.
            </p>

            {loaded && (
                <div className="space-y-4" data-testid="policy-pages">
                    {pages.map((page, index) => (
                        <section
                            key={page.key + index}
                            className="rounded-md border border-black p-3"
                        >
                            <div className="mb-2 flex flex-wrap items-center gap-2">
                                <input
                                    className="min-w-0 flex-1 rounded-md border border-black px-2 py-1 text-sm font-semibold"
                                    value={page.title}
                                    aria-label="Page title"
                                    onChange={(e) =>
                                        change(index, { title: e.target.value })
                                    }
                                />
                                <label className="flex items-center gap-1 text-xs">
                                    <input
                                        type="checkbox"
                                        checked={page.visible}
                                        onChange={(e) =>
                                            change(index, {
                                                visible: e.target.checked,
                                            })
                                        }
                                    />
                                    Visible
                                </label>
                                <button
                                    type="button"
                                    className={smallButton}
                                    disabled={index === 0}
                                    onClick={() => {
                                        setPages((list) => {
                                            const next = [...list];
                                            [next[index - 1], next[index]] = [
                                                next[index],
                                                next[index - 1],
                                            ];
                                            return next;
                                        });
                                        setDirty(true);
                                    }}
                                >
                                    ↑
                                </button>
                                <button
                                    type="button"
                                    className={smallButton}
                                    onClick={() => {
                                        if (
                                            window.confirm(
                                                `Delete "${page.title}"?`,
                                            )
                                        ) {
                                            setPages((list) =>
                                                list.filter(
                                                    (_, i) => i !== index,
                                                ),
                                            );
                                            setDirty(true);
                                        }
                                    }}
                                >
                                    Delete
                                </button>
                            </div>
                            <textarea
                                className="block w-full rounded-md border border-black px-2 py-1 text-sm"
                                rows={Math.min(
                                    16,
                                    Math.max(5, page.body.split("\n").length + 1),
                                )}
                                value={page.body}
                                aria-label={`${page.title} text`}
                                onChange={(e) =>
                                    change(index, { body: e.target.value })
                                }
                            />
                        </section>
                    ))}
                </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    className={smallButton}
                    onClick={() => {
                        setPages((list) => [
                            ...list,
                            {
                                key: `page-${Date.now()}`,
                                title: "New page",
                                body: "",
                                visible: true,
                            },
                        ]);
                        setDirty(true);
                    }}
                >
                    Add a page
                </button>
                <button
                    type="button"
                    className="rounded-md border border-black bg-black px-3 py-1 text-sm text-white"
                    onClick={save}
                >
                    Save
                </button>
                {dirty && (
                    <span className="text-xs text-muted-foreground">
                        Unsaved changes
                    </span>
                )}
                {enabled && (
                    <Link
                        className="ml-auto text-xs underline"
                        href={`/course/${product?.slug}/${productId}/policies`}
                    >
                        See what students see
                    </Link>
                )}
            </div>
        </DashboardContent>
    );
}
