import { BRAND } from "@courselit/utils";

/** The source code of the program that is running. Always shown: see packages/utils/src/brand.ts. */
export function SourceLink({ className = "" }: { className?: string }) {
    return (
        <a
            href={BRAND.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={`${BRAND.name}, a branch of ${BRAND.builtOn}`}
            className={`text-center text-xs underline-offset-2 opacity-80 hover:underline ${className}`}
            data-testid="source-link"
        >
            Source code
        </a>
    );
}
