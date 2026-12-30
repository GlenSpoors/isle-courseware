import { generateThemeStyles } from "@/lib/theme-styles";

/**
 * A slim bar at the top of a brand's shop pages (product page, checkout) with its logo and a
 * link back to the brand's own website, in the brand's menu colours. Shows nothing unless the
 * theme says where the brand's website is (Themes -> a theme -> Brand website).
 */
export function BrandBar({ theme }: { theme: any }) {
    const section = theme?.theme?.structure?.section;
    const url: string | undefined = section?.brandUrl;
    if (!url || !/^(https?:\/\/|\/)/i.test(url)) return null;
    const label: string = section?.brandLabel || "the main site";
    const logo: string | undefined = section?.brandLogo;

    return (
        <div className="courselit-theme isle-brand-bar">
            <style>
                {generateThemeStyles(theme, ".courselit-theme.isle-brand-bar")}
            </style>
            <div
                className="flex items-center gap-3 px-4 py-2 text-sm"
                style={{
                    background: "hsl(var(--sidebar-background))",
                    color: "hsl(var(--sidebar-foreground))",
                }}
            >
                {logo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo} alt={label} className="h-6 w-auto" />
                )}
                <a
                    href={url}
                    className="underline-offset-2 hover:underline"
                    style={{ color: "inherit" }}
                >
                    ← Back to {label}
                </a>
            </div>
        </div>
    );
}
