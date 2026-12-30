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
import { StaffCard } from "@components/public/lesson-viewer/activity-viewer";

const { permissions } = UIConstants;

const FILTERS = [
    { value: "", label: "All" },
    { value: "submitted", label: "Waiting for feedback" },
    { value: "needs-work", label: "Needs more work" },
    { value: "done", label: "Done" },
];

/**
 * Everything handed in across a course, grouped by activity, with a box to reply.
 */
export default function SubmissionsPage() {
    const params = useParams();
    const productId = params.id as string;
    const address = useContext(AddressContext);
    const { product } = useProduct(productId);
    const { toast } = useToast();
    const [status, setStatus] = useState("");
    const [items, setItems] = useState<any[]>([]);
    const [loaded, setLoaded] = useState(false);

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

    const load = useCallback(async () => {
        try {
            const response = await graph({
                query: `query ($c: String!, $s: String) { s: getCourseSubmissions(courseId: $c, status: $s) }`,
                variables: { c: productId, s: status || null },
            });
            setItems(response.s ?? []);
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setLoaded(true);
        }
    }, [graph, productId, status, toast]);

    useEffect(() => {
        void load();
    }, [load]);

    const reply = async (
        id: string,
        text: string,
        newStatus?: string,
        mark?: number | null,
    ) => {
        try {
            await graph({
                query: `mutation ($i: String!, $t: String, $s: String, $m: Float) { f: addSubmissionFeedback(submissionId: $i, text: $t, status: $s, mark: $m) }`,
                variables: { i: id, t: text, s: newStatus, m: mark },
            });
            await load();
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        }
    };

    const byActivity = items.reduce<Record<string, any[]>>((groups, item) => {
        (groups[item.lessonId] ??= []).push(item);
        return groups;
    }, {});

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
                { label: "Submissions", href: "#" },
            ]}
            permissions={[permissions.manageAnyCourse, permissions.manageCourse]}
        >
            <p className="text-sm text-muted-foreground">{product?.title}</p>
            <h1 className="mb-6 text-4xl font-semibold tracking-tight">
                Submissions
            </h1>
            <div className="mb-6 flex flex-wrap gap-2">
                {FILTERS.map((filter) => (
                    <button
                        key={filter.value}
                        type="button"
                        onClick={() => setStatus(filter.value)}
                        className={`rounded-md border border-black px-3 py-1 text-sm ${status === filter.value ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                    >
                        {filter.label}
                    </button>
                ))}
            </div>
            {loaded && items.length === 0 && (
                <p className="text-sm text-muted-foreground">Nothing here yet.</p>
            )}
            <div className="space-y-8" data-testid="submissions-list">
                {Object.entries(byActivity).map(([lessonId, group]) => (
                    <section key={lessonId} className="space-y-3">
                        <h2 className="text-lg font-semibold">
                            <Link
                                className="underline"
                                href={`/course/${product?.slug}/${productId}/${lessonId}?preview=true`}
                            >
                                {group[0].activityTitle || "Activity"}
                            </Link>
                        </h2>
                        {group.map((item) => (
                            <StaffCard
                                key={item.submissionId}
                                item={item}
                                reply={reply}
                            />
                        ))}
                    </section>
                ))}
            </div>
        </DashboardContent>
    );
}
