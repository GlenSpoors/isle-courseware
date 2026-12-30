import React, { useCallback, useContext, useEffect, useState } from "react";
import { Course, SiteInfo, UIConstants } from "@courselit/common-models";
import { FetchBuilder, checkPermission } from "@courselit/utils";
import {
    BLOG_TABLE_HEADER_NAME,
    BTN_NEW_BLOG,
    TOAST_TITLE_ERROR,
    MANAGE_BLOG_PAGE_HEADING,
    PRODUCTS_TABLE_HEADER_ACTIONS,
    PRODUCTS_TABLE_HEADER_STATUS,
    PRODUCT_TABLE_CONTEXT_MENU_EDIT_PAGE,
} from "../../../ui-config/strings";
import dynamic from "next/dynamic";
import { MoreVert } from "@courselit/icons";
import {
    MenuItem,
    Menu2,
    Button,
    Link,
    Table,
    TableHead,
    TableBody,
    useToast,
} from "@courselit/components-library";
import { usePathname } from "next/navigation";
import {
    AddressContext,
    SiteInfoContext,
    ProfileContext,
} from "@components/contexts";

const BlogItem = dynamic(() => import("./blog-item"));

export default function Blogs() {
    const [loading, setLoading] = useState(false);
    const address = useContext(AddressContext);
    const siteinfo = useContext(SiteInfoContext);
    const { profile } = useContext(ProfileContext);
    const [coursesPaginationOffset, setCoursesPaginationOffset] = useState(1);
    const [creatorCourses, setCreatorCourses] = useState<
        (Course & { published: boolean; privacy?: string })[]
    >([]);
    const [chosen, setChosen] = useState<string[]>([]);
    const [working, setWorking] = useState(false);
    const [endReached, setEndReached] = useState(false);
    const path = usePathname();
    const { toast } = useToast();

    const loadBlogs = useCallback(async () => {
        const query = `
    query {
      courses: getCoursesAsAdmin(
        offset: ${coursesPaginationOffset},
        filterBy: BLOG
      ) {
        id,
        title,
        featuredImage {
          thumbnail
        },
        courseId,
        published,
        privacy,
      }
    }
    `;
        const fetch = new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload(query)
            .setIsGraphQLEndpoint(true)
            .build();
        try {
            setLoading(true);
            setEndReached(false);
            const response = await fetch.exec();
            if (response.courses) {
                setCreatorCourses([...response.courses]);
                if (response.courses.length === 0) {
                    setEndReached(true);
                }
            }
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setLoading(false);
        }
    }, [address.backend, coursesPaginationOffset]);

    useEffect(() => {
        loadBlogs();
    }, []);

    useEffect(() => {
        loadBlogs();
    }, [coursesPaginationOffset, loadBlogs]);

    // Applies one change to every ticked blog, one at a time, with the same permission check as the blog's own Publish tab.
    const applyToChosen = async (change: { published?: boolean; privacy?: "PUBLIC" | "UNLISTED" }, what: string) => {
        if (!chosen.length) return;
        setWorking(true);
        let failed = 0;
        for (const id of chosen) {
            const fields = [
                change.published !== undefined ? `published: ${change.published}` : "",
                change.privacy ? `privacy: ${change.privacy}` : "",
            ].join(" ");
            try {
                await new FetchBuilder()
                    .setUrl(`${address.backend}/api/graph`)
                    .setPayload(`mutation { course: updateCourse(courseData: { id: ${JSON.stringify(id)} ${fields} }) { courseId } }`)
                    .setIsGraphQLEndpoint(true)
                    .build()
                    .exec();
            } catch {
                failed++;
            }
        }
        setWorking(false);
        toast({
            title: failed ? `${what}: ${failed} of ${chosen.length} could not be changed` : `${what}: ${chosen.length} done`,
            variant: failed ? "destructive" : undefined,
        });
        setChosen([]);
        loadBlogs();
    };

    const onDelete = (index: number) => {
        creatorCourses.splice(index, 1);
        setCreatorCourses([...creatorCourses]);
    };

    return (
        <div className="flex flex-col">
            <div className="flex justify-between items-center mb-8">
                <h1 className="text-4xl font-semibold mb-4">
                    {MANAGE_BLOG_PAGE_HEADING}
                </h1>
                <div className="flex items-center gap-4">
                    <Link href={`/dashboard/blog/new`}>
                        <Button>{BTN_NEW_BLOG}</Button>
                    </Link>
                    {profile &&
                        checkPermission(profile.permissions!, [
                            UIConstants.permissions.manageSite,
                        ]) && (
                            <Menu2 icon={<MoreVert />} variant="soft">
                                <MenuItem>
                                    <Link
                                        href={`/dashboard/page/blog?redirectTo=/dashboard/blogs`}
                                        className="flex w-full"
                                    >
                                        {PRODUCT_TABLE_CONTEXT_MENU_EDIT_PAGE}
                                    </Link>
                                </MenuItem>
                            </Menu2>
                        )}
                </div>
            </div>
            {chosen.length > 0 && (
                <div className="mb-4 flex flex-wrap items-center gap-2 text-sm" data-testid="blog-bulk">
                    <span className="font-semibold">{chosen.length} selected</span>
                    <Button size="sm" variant="soft" disabled={working} onClick={() => applyToChosen({ published: true }, "Published")}>Publish</Button>
                    <Button size="sm" variant="soft" disabled={working} onClick={() => applyToChosen({ published: false }, "Unpublished")}>Unpublish</Button>
                    <Button size="sm" variant="soft" disabled={working} onClick={() => applyToChosen({ privacy: "PUBLIC" }, "Listed")}>List</Button>
                    <Button size="sm" variant="soft" disabled={working} onClick={() => applyToChosen({ privacy: "UNLISTED" }, "Unlisted")}>Unlist</Button>
                    <Button size="sm" variant="soft" disabled={working} onClick={() => setChosen([])}>Clear</Button>
                </div>
            )}
            <Table aria-label="Products">
                <TableHead className="border-0 border-b border-slate-200">
                    <td className="w-8">
                        <input
                            type="checkbox"
                            aria-label="Select all on this page"
                            checked={creatorCourses.length > 0 && chosen.length === creatorCourses.length}
                            onChange={(e) => setChosen(e.target.checked ? creatorCourses.map((c) => c.courseId) : [])}
                        />
                    </td>
                    <td>{BLOG_TABLE_HEADER_NAME}</td>
                    <td align="right">{PRODUCTS_TABLE_HEADER_STATUS}</td>
                    <td align="right">Listed</td>
                    <td align="right">{PRODUCTS_TABLE_HEADER_ACTIONS}</td>
                </TableHead>
                <TableBody
                    loading={loading || false}
                    endReached={endReached}
                    page={coursesPaginationOffset}
                    onPageChange={(value: number) => {
                        setCoursesPaginationOffset(value);
                    }}
                >
                    {creatorCourses.map(
                        (
                            product: Course & {
                                published: boolean;
                                privacy?: string;
                            },
                            index: number,
                        ) => (
                            <BlogItem
                                key={product.courseId}
                                details={product}
                                position={index}
                                onDelete={onDelete}
                                selected={chosen.includes(product.courseId)}
                                onSelect={(on) =>
                                    setChosen((c) => (on ? [...c, product.courseId] : c.filter((x) => x !== product.courseId)))
                                }
                                siteinfo={siteinfo as SiteInfo}
                            />
                        ),
                    )}
                </TableBody>
            </Table>
            {/* {creatorCourses.length > 0 && (
                <div className="flex justify-center">
                    <Button
                        variant="soft"
                        onClick={() =>
                            setCoursesPaginationOffset(
                                coursesPaginationOffset + 1,
                            )
                        }
                    >
                        {LOAD_MORE_TEXT}
                    </Button>
                </div>
            )} */}
        </div>
    );
}
