"use client";

import { DATE_LOCALE } from "@courselit/utils";
import { useContext } from "react";
import { Music } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AddressContext } from "@components/contexts";
import { usePlays } from "@components/public/use-play-counter";
import type { ProductWithAdminProps } from "@/hooks/use-product";

/** How often each audio item of a product was played (lib/track-plays.ts). Nothing for a product without sound. */
export default function PlaysCard({ product }: { product: ProductWithAdminProps }) {
    const address = useContext(AddressContext);
    const tracks = (product.lessons ?? []).filter((l) => String(l.type).toLowerCase() === "audio");
    const plays = usePlays(address.backend, product.courseId, tracks.length > 0);
    if (!plays || !tracks.length) return null;
    const n = (x?: number) => (x ?? 0).toLocaleString(DATE_LOCALE);

    return (
        <Card className="mt-4" data-testid="plays-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Plays</CardTitle>
                <Music className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-xs text-muted-foreground">
                            <th className="py-1 font-normal">Track</th>
                            <th className="py-1 text-right font-normal">Last 30 days</th>
                            <th className="py-1 text-right font-normal">In all</th>
                        </tr>
                    </thead>
                    <tbody className="tabular-nums">
                        {tracks.map((t) => (
                            <tr key={t.lessonId} className="border-t">
                                <td className="py-1">{t.title}</td>
                                <td className="py-1 text-right">{n(plays.tracks[t.lessonId]?.month)}</td>
                                <td className="py-1 text-right">{n(plays.tracks[t.lessonId]?.all)}</td>
                            </tr>
                        ))}
                        <tr className="border-t font-semibold">
                            <td className="py-1">All tracks</td>
                            <td className="py-1 text-right">{n(plays.month)}</td>
                            <td className="py-1 text-right">{n(plays.all)}</td>
                        </tr>
                    </tbody>
                </table>
                <p className="mt-2 text-xs text-muted-foreground">
                    A play is 30 seconds listened to, or half of a shorter track. Your own listening is not counted.
                    {plays.since ? ` First play counted: ${plays.since}.` : ""}
                </p>
            </CardContent>
        </Card>
    );
}
