import { Card, CardContent } from "@/components/ui/card";
import Link from "./link";
import { cn } from "@/lib/utils";
import { Image } from "./image";

interface ContentCardImageProps extends React.HTMLAttributes<HTMLDivElement> {
    src: string;
    alt?: string;
    /** Products show as a square; `anchorY` (0 top … 100 bottom) picks the part that shows. */
    square?: boolean;
    anchorY?: number;
}

export function ContentCardImage({
    src,
    alt,
    className,
    square,
    anchorY,
    ...props
}: ContentCardImageProps) {
    return (
        <div className={cn("", className)} {...props}>
            <Image
                src={src}
                alt={alt}
                loading="lazy"
                square={square}
                anchorY={anchorY}
            />
        </div>
    );
}

interface ContentCardHeaderProps
    extends React.HTMLAttributes<HTMLHeadingElement> {
    children: string | JSX.Element;
}

/** Two lines at most (the whole title shows on hover), a step smaller when long, so a long name never makes the card taller. */
export function ContentCardHeader({
    children,
    className,
    ...props
}: ContentCardHeaderProps) {
    const text = typeof children === "string" ? children : undefined;
    const long = !!text && text.length > 36;
    return (
        <h3
            className={cn(
                long ? "text-lg leading-snug" : "text-xl",
                "font-semibold mb-3",
                className,
            )}
            title={text}
            style={{
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
                overflowWrap: "anywhere",
            }}
            {...props}
        >
            {children}
        </h3>
    );
}

interface ContentCardContentProps extends React.HTMLAttributes<HTMLDivElement> {
    children: string | JSX.Element | (string | JSX.Element)[];
    className?: string;
}

export function ContentCardContent({
    children,
    className,
    ...props
}: ContentCardContentProps) {
    return (
        <CardContent className={cn("p-4 grow", className)} {...props}>
            {children}
        </CardContent>
    );
}

interface ContentCardProps extends React.HTMLAttributes<HTMLDivElement> {
    children: string | JSX.Element | (string | JSX.Element)[];
    href: string;
}

export function ContentCard({ children, href }: ContentCardProps) {
    // In a card grid the card fills its cell (`h-full`), so every card is the same size.
    return (
        <Link href={href}>
            <Card className="flex h-full flex-col overflow-hidden transition-all duration-300 hover:shadow-lg hover:-translate-y-1">
                {children}
            </Card>
        </Link>
    );
}
