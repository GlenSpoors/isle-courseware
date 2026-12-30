"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@courselit/components-library";
import { TOAST_TITLE_ERROR, TOAST_TITLE_SUCCESS } from "@ui-config/strings";
import { useGraphQLFetch } from "@/hooks/use-graphql-fetch";

const MUTATION_COPY = `
    mutation ($id: String!) {
        copy: duplicateCourse(id: $id) {
            courseId
        }
    }
`;

/** Makes a draft copy of this product (settings, text, sessions and items) to start a variation from. */
export default function ProductCopy({ product }: { product: any }) {
    const { toast } = useToast();
    const router = useRouter();
    const fetch = useGraphQLFetch();
    const [busy, setBusy] = useState(false);

    const copy = async () => {
        if (!product?.courseId) return;
        setBusy(true);
        try {
            const response = await fetch
                .setPayload({
                    query: MUTATION_COPY,
                    variables: { id: product.courseId },
                })
                .build()
                .exec();
            const id = response?.copy?.courseId;
            if (id) {
                toast({
                    title: TOAST_TITLE_SUCCESS,
                    description:
                        "Copied as a draft. Pictures, files, pricing and members are not copied; add them to the copy.",
                });
                router.push(`/dashboard/product/${id}/manage`);
            }
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setBusy(false);
        }
    };

    return (
        <Button variant="outline" disabled={busy} onClick={() => void copy()}>
            <Copy className="mr-1 h-4 w-4" />
            {busy ? "Copying…" : "Copy this product"}
        </Button>
    );
}
