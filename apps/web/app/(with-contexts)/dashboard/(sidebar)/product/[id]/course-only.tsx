"use client";

import { useEffect, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import useProduct from "@/hooks/use-product";
import { isMedia } from "@/lib/product-kinds";

/** Media has no class, hand-ins or academic policies: such an address leads back to the product. */
export default function CourseOnly({ children }: { children: ReactNode }) {
    const id = useParams().id as string;
    const router = useRouter();
    const { product } = useProduct(id);
    const media = Boolean(product) && isMedia(product as any);
    useEffect(() => {
        if (media) router.replace(`/dashboard/product/${id}`);
    }, [media, id, router]);
    return media ? null : <>{children}</>;
}
