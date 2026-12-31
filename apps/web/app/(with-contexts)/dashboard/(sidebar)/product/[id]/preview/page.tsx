"use client";

import { productPath } from "@courselit/utils";
import { useState } from "react";
import { useParams } from "next/navigation";
import DashboardContent from "@components/admin/dashboard-content";
import DevicePreview from "@components/admin/device-preview";
import useProduct from "@/hooks/use-product";
import { truncate } from "@ui-lib/utils";
import { UIConstants } from "@courselit/common-models";
import { MANAGE_COURSES_PAGE_HEADING } from "@ui-config/strings";
import { appendCourseViewerSessionParamsToHref } from "@/lib/course-viewer-session-params";

const { permissions } = UIConstants;

type View = "page" | "inside";

/**
 * Preview a product as a member sees it, at desktop, tablet or phone size:
 * the public product page, or the inside of the product (as if they owned it).
 */
export default function PreviewPage() {
    const params = useParams();
    const productId = params?.id as string;
    const { product } = useProduct(productId);
    const [view, setView] = useState<View>("page");

    const breadcrumbs = [
        { label: MANAGE_COURSES_PAGE_HEADING, href: "/dashboard/products" },
        {
            label: product ? truncate(product.title || "", 20) || "..." : "...",
            href: `/dashboard/product/${productId}`,
        },
        { label: "Preview", href: "#" },
    ];

    const url =
        view === "page"
            ? `/p/${encodeURIComponent(product?.pageId ?? "")}`
            : appendCourseViewerSessionParamsToHref(
                  productPath(product as any),
                  {
                      preview: true,
                      returnTo: `/dashboard/product/${productId}/preview`,
                  },
              );

    return (
        <DashboardContent
            breadcrumbs={breadcrumbs}
            permissions={[
                permissions.manageAnyCourse,
                permissions.manageCourse,
            ]}
        >
            <div className="space-y-4">
                <h1 className="text-4xl font-semibold">
                    {product?.title || "…"}
                </h1>
                <div className="flex flex-wrap gap-2" role="group" aria-label="What to preview">
                    {(
                        [
                            ["page", "Product page"],
                            ["inside", "Inside the product"],
                        ] as [View, string][]
                    ).map(([key, text]) => (
                        <button
                            key={key}
                            type="button"
                            aria-pressed={view === key}
                            onClick={() => setView(key)}
                            className={`rounded-md border border-black px-3 py-1 text-sm ${view === key ? "bg-black text-white" : "bg-white text-black hover:bg-neutral-200"}`}
                        >
                            {text}
                        </button>
                    ))}
                </div>
                <DevicePreview
                    key={view}
                    label={
                        view === "page"
                            ? "What visitors see before they buy"
                            : "What a member sees once they have it"
                    }
                    saved={Boolean(product?.pageId && product?.slug)}
                    url={url}
                    height="75vh"
                    note={
                        view === "page"
                            ? "Shows the published page. An unpublished product may not show here."
                            : "Opens the product the way a member would, without changing anyone's progress."
                    }
                />
            </div>
        </DashboardContent>
    );
}
