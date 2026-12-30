import React, { Fragment, ReactNode } from "react";
import { State, WidgetInstance } from "@courselit/common-models";
import { Footer, Header } from "@courselit/page-blocks";
import { Toaster } from "@courselit/components-library";
import EditableWidget from "./editable-widget";
import { generateThemeStyles } from "@/lib/theme-styles";
import { Theme } from "@courselit/page-models";

type PageData = Record<string, unknown> & {
    pageType?: "product" | "site" | "blog" | "community";
};

interface TemplateProps {
    layout: Partial<WidgetInstance>[];
    pageData: PageData;
    editing?: boolean;
    onEditClick?: (widgetId: string) => void;
    children?: ReactNode;
    childrenOnTop?: boolean;
    // Shown under the page's banner block (title and picture), or after the last block if there is no banner.
    afterBanner?: ReactNode;
    bodyStyle?: React.CSSProperties;
    onAddWidgetBelow?: (index: number) => void;
    onMoveWidgetUp?: (index: number) => void;
    onMoveWidgetDown?: (index: number) => void;
    state: State;
    id?: string;
    injectThemeStyles?: boolean;
}

const Template = (props: TemplateProps) => {
    const {
        layout,
        pageData,
        editing = false,
        onEditClick,
        children,
        childrenOnTop = false,
        afterBanner,
        bodyStyle,
        onAddWidgetBelow,
        onMoveWidgetUp,
        onMoveWidgetDown,
        state,
    } = props;

    const normalizedPageData = {
        ...pageData,
        pageType: pageData.pageType ?? "site",
    } as PageData & { pageType: "product" | "site" | "blog" | "community" };

    if (!layout) return <></>;
    const footer = layout.filter(
        (widget) => widget.name === Footer.metadata.name,
    )[0];
    const header = layout.filter(
        (widget) => widget.name === Header.metadata.name,
    )[0];
    const headerFooterNames = [Header.metadata.name, Footer.metadata.name];
    const widgetsWithoutHeaderAndFooter = layout.filter(
        (widget) => !headerFooterNames.includes(widget.name ?? ""),
    );
    const pageWidgets = widgetsWithoutHeaderAndFooter.map(
        (item: any, index: number) => (
            <EditableWidget
                item={item}
                key={item.widgetId}
                editing={editing}
                onEditClick={onEditClick}
                pageData={normalizedPageData}
                allowsWidgetAddition={true}
                allowsUpwardMovement={index !== 0}
                allowsDownwardMovement={
                    widgetsWithoutHeaderAndFooter.length - 1 !== index
                }
                onAddWidgetBelow={onAddWidgetBelow}
                onMoveWidgetDown={onMoveWidgetDown}
                onMoveWidgetUp={onMoveWidgetUp}
                index={index + 1}
                state={state}
            />
        ),
    );
    if (afterBanner) {
        const banner = widgetsWithoutHeaderAndFooter.findIndex(
            (widget) => widget.name === "banner",
        );
        pageWidgets.splice(
            banner === -1 ? pageWidgets.length : banner + 1,
            0,
            <Fragment key="after-banner">{afterBanner}</Fragment>,
        );
    }

    const body = `min-h-screen bg-background${bodyStyle ? " isle-look text-foreground" : ""}`;

    return (
        <div className="flex flex-col bg-background courselit-theme">
            {header && (
                <EditableWidget
                    item={header}
                    editing={editing}
                    pageData={normalizedPageData}
                    onEditClick={onEditClick}
                    allowsWidgetAddition={true}
                    onAddWidgetBelow={onAddWidgetBelow}
                    onMoveWidgetDown={onMoveWidgetDown}
                    onMoveWidgetUp={onMoveWidgetUp}
                    index={0}
                    state={state}
                />
            )}
            {childrenOnTop && (
                <div className={body} style={bodyStyle}>
                    {children}
                    {pageWidgets}
                </div>
            )}
            {!childrenOnTop && (
                <div className={body} style={bodyStyle}>
                    {pageWidgets}
                    {children}
                </div>
            )}
            {footer && (
                <EditableWidget
                    item={footer}
                    pageData={normalizedPageData}
                    editing={editing}
                    onEditClick={onEditClick}
                    index={layout.length - 1}
                    state={state}
                />
            )}
            <Toaster />
            <style>{generateThemeStyles(state.theme as Theme)}</style>
        </div>
    );
};

export default Template;
