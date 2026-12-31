import type { ReactNode } from "react";
import CourseOnly from "../course-only";

/** For courses only: what students hand in. */
export default function Layout({ children }: { children: ReactNode }) {
    return <CourseOnly>{children}</CourseOnly>;
}
