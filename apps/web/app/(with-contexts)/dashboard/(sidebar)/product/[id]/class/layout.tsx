import type { ReactNode } from "react";
import CourseOnly from "../course-only";

/** For courses only: the class list and attendance. */
export default function Layout({ children }: { children: ReactNode }) {
    return <CourseOnly>{children}</CourseOnly>;
}
