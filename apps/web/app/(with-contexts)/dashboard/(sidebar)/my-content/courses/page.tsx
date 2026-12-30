import { Constants } from "@courselit/common-models";
import DashboardContent from "@components/admin/dashboard-content";
import { MY_COURSES_HEADER } from "@ui-config/strings";
import type { Metadata, ResolvingMetadata } from "next";
import MyContentView from "../my-content-view";

export async function generateMetadata(
    _: any,
    parent: ResolvingMetadata,
): Promise<Metadata> {
    return {
        title: `${MY_COURSES_HEADER} | ${(await parent)?.title?.absolute}`,
    };
}

export default function Page() {
    return (
        <DashboardContent breadcrumbs={[{ label: MY_COURSES_HEADER, href: "#" }]}>
            <MyContentView type={Constants.MembershipEntityType.COURSE} group="courses" />
        </DashboardContent>
    );
}
