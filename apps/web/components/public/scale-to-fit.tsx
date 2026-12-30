"use client";

import { ReactNode, useEffect, useRef, useState } from "react";

/** Shows something of a fixed size (a certificate) whole, made smaller when the space is narrower than it is. */
export default function ScaleToFit({
    width,
    height,
    children,
}: {
    width: number;
    height: number;
    children: ReactNode;
}) {
    const box = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(1);

    useEffect(() => {
        const element = box.current;
        if (!element) return;
        const fit = () => {
            if (element.clientWidth) {
                setScale(Math.min(1, element.clientWidth / width));
            }
        };
        fit();
        if (typeof ResizeObserver === "undefined") return;
        const watcher = new ResizeObserver(fit);
        watcher.observe(element);
        return () => watcher.disconnect();
    }, [width]);

    return (
        <div
            ref={box}
            className="w-full overflow-hidden"
            style={{ height: height * scale }}
        >
            <div
                style={{
                    width,
                    height,
                    transform: `scale(${scale})`,
                    transformOrigin: "top left",
                    // Centred while there is room to spare.
                    marginLeft: `max(0px, calc((100% - ${width * scale}px) / 2))`,
                }}
            >
                {children}
            </div>
        </div>
    );
}
