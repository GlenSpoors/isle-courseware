import { getFullSiteSetup } from "@ui-lib/utils";

/** The site's shared header widget (as a one-item layout), or [] when it cannot be read. */
export async function getHeaderLayout(address: string): Promise<any[]> {
    try {
        const siteInfo: any = await getFullSiteSetup(address);
        return (siteInfo?.page?.layout || []).filter(
            (w: any) => w.name === "header",
        );
    } catch (error) {
        return [];
    }
}
