"use client";

import {
    useContext,
    useEffect,
    useState,
    use,
    type CSSProperties,
} from "react";
import { isEnrolled } from "@ui-lib/utils";
import { ArrowRight } from "@courselit/icons";
import {
    COURSE_PROGRESS_START,
    ENROLL_BUTTON_TEXT,
    FREE_BUTTON_TEXT,
    BTN_VIEW_CERTIFICATE,
} from "@ui-config/strings";
import { isFreeProduct } from "@/lib/free-product";
import {
    Link,
    getSymbolFromCurrency,
    Image,
} from "@courselit/components-library";
import { TextRenderer } from "@courselit/page-blocks";
import { TableOfContent } from "@components/table-of-content";
import {
    AddressContext,
    ProfileContext,
    SiteInfoContext,
    ThemeContext,
} from "@components/contexts";
import { getProduct } from "./helpers";
import { getUserProfile } from "@/app/(with-contexts)/helpers";
import { FetchBuilder } from "@courselit/utils";
import { BadgeCheck } from "lucide-react";
import { emptyDoc as TextEditorEmptyDoc } from "@courselit/text-editor";
import WidgetErrorBoundary from "@components/public/base-layout/template/widget-error-boundary";
import { Button, Header1 } from "@courselit/page-primitives";
import {
    getCourseViewerSessionParams,
    appendCourseViewerSessionParamsToHref,
} from "@/lib/course-viewer-session-params";
import { useRouter, useSearchParams } from "next/navigation";
import { configFor, isResource, kindOf } from "@/lib/product-kinds";
import ProductAbout from "@components/public/product-about";
import AlbumPage from "@components/public/album-page";
import type { Profile } from "@courselit/common-models";

export default function ProductPage(props: {
    params: Promise<{ slug: string; id: string }>;
}) {
    const params = use(props.params);
    const { id } = params;
    const [product, setProduct] = useState<any>(null);
    const { profile, setProfile } = useContext(ProfileContext);
    const siteInfo = useContext(SiteInfoContext);
    const address = useContext(AddressContext);
    const searchParams = useSearchParams();
    const viewerSessionParams = getCourseViewerSessionParams(searchParams);
    const [progress, setProgress] = useState<any>(null);
    const { theme } = useContext(ThemeContext);
    const router = useRouter();

    useEffect(() => {
        if (id) {
            getProduct(
                id,
                address.backend,
                Boolean(viewerSessionParams.preview),
            ).then((product) => {
                setProduct(product);
            });
        }
    }, [id, viewerSessionParams.preview]);

    useEffect(() => {
        if (product) {
            getUserProfile(address.backend).then((profile) => {
                setProfile(profile);
                setProgress(
                    profile?.purchases?.find(
                        (purchase) => purchase.courseId === product.courseId,
                    ),
                );
            });
        }
    }, [product]);

    // Finished before certificates were switched on? Ask for it now.
    useEffect(() => {
        if (
            !product?.certificate ||
            !progress ||
            progress.certificateId ||
            !progress.completedLessons?.length
        )
            return;
        new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload({
                query: `mutation ($c: String!) { id: claimCertificate(courseId: $c) }`,
                variables: { c: product.courseId },
            })
            .setIsGraphQLEndpoint(true)
            .build()
            .exec()
            .then((response: any) => {
                if (response.id)
                    setProgress({ ...progress, certificateId: response.id });
            })
            .catch(() => undefined);
    }, [product?.courseId, progress?.courseId]);

    const resource = Boolean(product) && isResource(product);
    const canOpen = Boolean(product?.isPreview) || Boolean(
        profile?.userId && product && isEnrolled(product.courseId, profile as Profile),
    );
    // A resource (album, book, software…) has no start page: go straight to its content.
    // The "About" link in a resource's menu asks for the page instead (?about=1).
    const wantsAbout = searchParams?.get("about") === "1";
    const goStraightIn =
        resource &&
        canOpen &&
        Boolean(product?.firstLesson) &&
        !wantsAbout &&
        product?.kind !== "album";

    useEffect(() => {
        if (goStraightIn) {
            router.replace(
                appendCourseViewerSessionParamsToHref(
                    `/course/${product.slug}/${product.courseId}/${product.firstLesson}`,
                    viewerSessionParams,
                ),
            );
        }
    }, [goStraightIn]);

    if (!product || !siteInfo || goStraightIn) {
        return null;
    }

    // An album you own is one page: player, tracks and lyrics (its About page is separate, ?about=1).
    if (product.kind === "album" && canOpen && !wantsAbout) {
        return (
            <AlbumPage
                product={product}
                preview={Boolean(product.isPreview)}
                viewerSessionParams={viewerSessionParams}
            />
        );
    }

    const descriptionJson = product.description
        ? JSON.parse(product.description)
        : TextEditorEmptyDoc;
    const viewerProfile = profile?.userId ? (profile as Profile) : undefined;
    const enrolled = Boolean(
        viewerProfile && isEnrolled(product.courseId, viewerProfile),
    );
    const isPreview = Boolean(product.isPreview);
    const free = isFreeProduct(product);

    return (
        <div className="flex flex-col pb-10 lg:max-w-[40rem] xl:max-w-[48rem] mx-auto">
            <Header1 className="isle-title mb-2 text-foreground" theme={theme.theme}>
                {product.title}
            </Header1>
            {progress?.certificateId && (
                <Link
                    href={`/accomplishment/${progress.certificateId}`}
                    className="mb-4"
                >
                    <Button theme={theme.theme}>
                        <BadgeCheck className="h-4 w-4" />{" "}
                        {BTN_VIEW_CERTIFICATE}
                    </Button>
                </Link>
            )}
            {!enrolled && !isPreview && (
                <div>
                    <div className="flex justify-between items-center">
                        <div className="font-medium flex items-center">
                            {!free && (
                                <>
                                    {getSymbolFromCurrency(
                                        siteInfo.currencyISOCode ?? "",
                                    )}
                                    {product.cost}
                                    <span className="text-sm text-muted-foreground ml-1">
                                        {product.costType ?? ""}
                                    </span>
                                </>
                            )}
                        </div>
                        <Link
                            href={`/checkout?type=course&id=${product.courseId}`}
                        >
                            <Button theme={theme.theme}>
                                {free ? FREE_BUTTON_TEXT : ENROLL_BUTTON_TEXT}
                            </Button>
                        </Link>
                    </div>
                </div>
            )}
            {product.featuredImage && (
                <div className="flex justify-center">
                    <div
                        className={
                            resource
                                ? "mb-3 w-full md:max-w-sm"
                                : "mb-3 w-full max-h-[200px] overflow-hidden rounded-md md:max-w-screen-md [&_img]:max-h-[200px] [&_img]:w-full [&_img]:object-cover [&_img]:[object-position:50%_var(--anchor)]"
                        }
                        style={
                            {
                                "--anchor": `${
                                    typeof product.featuredImageAnchor ===
                                    "number"
                                        ? product.featuredImageAnchor
                                        : 50
                                }%`,
                            } as CSSProperties
                        }
                    >
                        <Image
                            alt={product.featuredImage.caption}
                            src={product.featuredImage.file!}
                            loading="eager"
                            sizes="50vw"
                            square={resource}
                            anchorY={product.featuredImageAnchor}
                        />
                    </div>
                </div>
            )}
            {resource && (
                <div className="mb-4">
                    <ProductAbout product={product} />
                </div>
            )}
            <div className="overflow-hidden">
                <div className="flex flex-col gap-4 text-foreground">
                    <TableOfContent
                        json={descriptionJson}
                        theme={theme.theme}
                    />
                    <WidgetErrorBoundary widgetName="text-editor">
                        <TextRenderer
                            json={descriptionJson}
                            theme={theme.theme}
                        />
                    </WidgetErrorBoundary>
                </div>
            </div>
            {(enrolled || isPreview) && product.firstLesson && resource && (
                <div className="mt-6 flex justify-center">
                    <Link
                        href={appendCourseViewerSessionParamsToHref(
                            product.kind === "album"
                                ? `/course/${product.slug}/${product.courseId}`
                                : `/course/${product.slug}/${product.courseId}/${product.firstLesson}`,
                            viewerSessionParams,
                        )}
                    >
                        <Button
                            theme={theme.theme}
                            className="flex gap-1 items-center"
                        >
                            {configFor(kindOf(product))?.enterLabel ?? "Open"}
                            <ArrowRight />
                        </Button>
                    </Link>
                </div>
            )}
            {(enrolled || isPreview) && product.firstLesson && !resource && (
                <div className="mt-4 flex justify-center">
                    <Link
                        href={appendCourseViewerSessionParamsToHref(
                            `/course/${product.slug}/${product.courseId}/${product.firstLesson}`,
                            viewerSessionParams,
                        )}
                    >
                        <Button
                            theme={theme.theme}
                            className="flex gap-1 items-center"
                        >
                            {COURSE_PROGRESS_START}
                            <ArrowRight />
                        </Button>
                    </Link>
                </div>
            )}
        </div>
    );
}
