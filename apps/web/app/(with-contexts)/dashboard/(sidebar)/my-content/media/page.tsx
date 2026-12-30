import { Constants } from "@courselit/common-models";
import DashboardContent from "@components/admin/dashboard-content";
import { MY_MEDIA_HEADER } from "@ui-config/strings";
import type { Metadata, ResolvingMetadata } from "next";
import MyContentView from "../my-content-view";

export async function generateMetadata(
    _: any,
    parent: ResolvingMetadata,
): Promise<Metadata> {
    return {
        title: `${MY_MEDIA_HEADER} | ${(await parent)?.title?.absolute}`,
    };
}

export default function Page() {
    return (
        <DashboardContent breadcrumbs={[{ label: MY_MEDIA_HEADER, href: "#" }]}>
            <MyContentView type={Constants.MembershipEntityType.COURSE} group="media" />
        </DashboardContent>
    );
}
