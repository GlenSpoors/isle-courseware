import React, { useEffect, useState } from "react";
import Settings, { DEFAULT_HEADER_ICONS, HEADER_ICONS, Layout, Link } from "../settings";
import LinkEditor from "./link-editor";
import {
    AdminWidgetPanel,
    AdminWidgetPanelContainer,
    Select,
    Checkbox,
    Tooltip,
    PageBuilderSlider,
    MaxWidthSelector,
    FormField,
    Form,
    Button,
} from "@courselit/components-library";
import { Help } from "@courselit/icons";
import {
    spacingBetweenLinks as defaultSpacingBetweenLinks,
    linkFontWeight as defaultLinkFontWeight,
    linkAlignment as defaultLinkAlignment,
    showLoginControl as defaultShowLoginControl,
} from "../defaults";
import { DragAndDrop } from "@courselit/components-library";
import { generateUniqueId } from "@courselit/utils";
import { Theme, ThemeStyle } from "@courselit/page-models";

interface AdminWidgetProps {
    settings: Settings;
    onChange: (...args: any[]) => void;
    theme: Theme;
}

export default function AdminWidget({
    settings,
    onChange,
    theme,
}: AdminWidgetProps): JSX.Element {
    const [links, setLinks] = useState(settings.links || []);
    const [linkAlignment, setLinkAlignment] = useState(
        settings.linkAlignment || defaultLinkAlignment,
    );
    const [showLoginControl, setShowLoginControl] = useState<
        boolean | undefined
    >(settings.showLoginControl || defaultShowLoginControl);
    const [linkFontWeight, setLinkFontWeight] = useState(
        settings.linkFontWeight || defaultLinkFontWeight,
    );
    const [spacingBetweenLinks, setSpacingBetweenLinks] = useState<
        number | undefined
    >(settings.spacingBetweenLinks || defaultSpacingBetweenLinks);
    const [maxWidth, setMaxWidth] = useState<
        ThemeStyle["structure"]["page"]["width"]
    >(settings.maxWidth);
    const [githubRepo, setGithubRepo] = useState<string | undefined>(
        settings.githubRepo,
    );
    const [showGithubStars, setShowGithubStars] = useState<boolean | undefined>(
        settings.showGithubStars || false,
    );
    const [layout, setLayout] = useState<Layout>(settings.layout || "fixed");
    const [backdropBlur, setBackdropBlur] = useState<boolean | undefined>(
        settings.backdropBlur || false,
    );

    // Icons at the right of the bar: the ones ticked, in this order (the unticked ones are kept below, out of the bar).
    const [iconOrder, setIconOrder] = useState<string[]>(() => {
        const on = settings.headerIcons ?? DEFAULT_HEADER_ICONS;
        return on.concat(DEFAULT_HEADER_ICONS.filter((id) => !on.includes(id)));
    });
    const [iconsOn, setIconsOn] = useState<string[]>(
        settings.headerIcons ?? DEFAULT_HEADER_ICONS,
    );
    const headerIcons = iconOrder.filter((id) => iconsOn.includes(id));
    const moveIcon = (id: string, by: number) => {
        const at = iconOrder.indexOf(id);
        const to = at + by;
        if (to < 0 || to >= iconOrder.length) return;
        const next = iconOrder.slice();
        next.splice(at, 1);
        next.splice(to, 0, id);
        setIconOrder(next);
    };

    useEffect(() => {
        onChange({
            links,
            linkAlignment,
            showLoginControl,
            linkFontWeight,
            spacingBetweenLinks,
            maxWidth,
            githubRepo,
            showGithubStars,
            layout,
            backdropBlur,
            headerIcons,
        });
    }, [
        links,
        linkAlignment,
        showLoginControl,
        linkFontWeight,
        spacingBetweenLinks,
        maxWidth,
        githubRepo,
        showGithubStars,
        layout,
        backdropBlur,
        iconOrder,
        iconsOn,
    ]);

    const onLinkChanged = (index: number, link: Link) => {
        links[index] = link;
        setLinks([...links]);
    };

    const onLinkDeleted = (index: number) => {
        links.splice(index, 1);
        setLinks([...links]);
    };

    const addNewLink = () => {
        const link: Link = {
            label: "Link",
            href: "https://courselit.app",
            id: generateUniqueId(),
        };
        setLinks([...links, link]);
    };

    return (
        <AdminWidgetPanelContainer
            type="multiple"
            defaultValue={["links", "icons", "github-repo", "design"]}
        >
            <AdminWidgetPanel title="Links" value="links">
                <DragAndDrop
                    items={links.map((link: Link, index: number) => ({
                        link,
                        index,
                        id: link.id || generateUniqueId(),
                        onChange: onLinkChanged,
                        onDelete: onLinkDeleted,
                    }))}
                    Renderer={LinkEditor}
                    key={JSON.stringify(links)}
                    onChange={(items: any) => {
                        const newLinks = [...items.map((item) => item.link)];
                        if (
                            JSON.stringify(newLinks) !== JSON.stringify(links)
                        ) {
                            setLinks(newLinks);
                        }
                    }}
                />
                <div className="flex justify-end">
                    <Button onClick={addNewLink} fullWidth>
                        Add new link
                    </Button>
                </div>
            </AdminWidgetPanel>

            <AdminWidgetPanel title="Github Repo" value="github-repo">
                <Form>
                    <FormField
                        label="Github Repo"
                        value={githubRepo}
                        onChange={(e) => setGithubRepo(e.target.value)}
                        placeholder="owner/repo"
                    />
                </Form>
                <div className="flex justify-between">
                    <div className="flex grow items-center gap-1">
                        <p>Show Github Stars</p>
                    </div>
                    <Checkbox
                        checked={showGithubStars}
                        onChange={(value: boolean) => setShowGithubStars(value)}
                    />
                </div>
            </AdminWidgetPanel>
            <AdminWidgetPanel title="Design" value="design">
                <Select
                    title="Layout"
                    value={layout}
                    options={[
                        { label: "Fixed", value: "fixed" },
                        { label: "Floating", value: "floating" },
                    ]}
                    onChange={(value: Layout) => setLayout(value)}
                />
                <Select
                    title="Link font weight"
                    value={linkFontWeight}
                    options={[
                        { label: "Thin", value: "font-light" },
                        { label: "Normal", value: "font-normal" },
                        { label: "Bold", value: "font-bold" },
                    ]}
                    onChange={(
                        value: "font-light" | "font-normal" | "font-bold",
                    ) => setLinkFontWeight(value)}
                />
                <Select
                    title="Menu alignment"
                    value={linkAlignment}
                    options={[
                        { label: "Left", value: "left" },
                        { label: "Right", value: "right" },
                        { label: "Center", value: "center" },
                    ]}
                    onChange={(value: "left" | "right" | "center") =>
                        setLinkAlignment(value)
                    }
                />
                <PageBuilderSlider
                    title="Space between links"
                    value={spacingBetweenLinks}
                    max={64}
                    min={16}
                    onChange={setSpacingBetweenLinks}
                />
                <MaxWidthSelector
                    value={maxWidth || theme.theme.structure.page.width}
                    onChange={setMaxWidth}
                />
                <div className="flex justify-between">
                    <div className="flex grow items-center gap-1">
                        <p>Backdrop blur</p>
                        <Tooltip title="Makes the background translucent">
                            <Help />
                        </Tooltip>
                    </div>
                    <Checkbox
                        checked={backdropBlur}
                        onChange={(value: boolean) => setBackdropBlur(value)}
                    />
                </div>
            </AdminWidgetPanel>
            <AdminWidgetPanel title="Icons" value="icons">
                <p className="text-sm text-muted-foreground">
                    The icons at the right of the bar, left to right. Untick to hide one; use the arrows to move it. Members&apos; icons show only to signed-in members, and the cart only when something is in it.
                </p>
                <div className="flex flex-col gap-1" data-testid="header-icon-order">
                    {iconOrder.map((id, i) => (
                        <div key={id} className="flex items-center gap-2">
                            <Checkbox
                                checked={iconsOn.includes(id)}
                                onChange={(value: boolean) =>
                                    setIconsOn(value ? iconsOn.concat(id) : iconsOn.filter((x) => x !== id))
                                }
                            />
                            <span className="grow">{HEADER_ICONS.find((x) => x.id === id)?.label}</span>
                            <button type="button" aria-label="Move left" disabled={i === 0} onClick={() => moveIcon(id, -1)} className="px-1 disabled:opacity-30">↑</button>
                            <button type="button" aria-label="Move right" disabled={i === iconOrder.length - 1} onClick={() => moveIcon(id, 1)} className="px-1 disabled:opacity-30">↓</button>
                        </div>
                    ))}
                </div>
            </AdminWidgetPanel>
            <AdminWidgetPanel title="Other settings" value="other-settings">
                <div className="flex justify-between">
                    <div className="flex grow items-center gap-1">
                        <p>Show login button</p>
                        <Tooltip title="The login button, located in the top right corner, is used to access account-related links">
                            <Help />
                        </Tooltip>
                    </div>
                    <Checkbox
                        checked={showLoginControl}
                        onChange={(value: boolean) =>
                            setShowLoginControl(value)
                        }
                    />
                </div>
            </AdminWidgetPanel>
        </AdminWidgetPanelContainer>
    );
}
