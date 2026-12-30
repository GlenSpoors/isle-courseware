import { WidgetDefaultSettings } from "@courselit/common-models";
import type { FooterLook } from "@courselit/utils";

export interface Link {
    label: string;
    /** Empty: plain words, not a link. */
    href: string;
    id: string;
}

export interface Section {
    name: string;
    links: Link[];
    id: string;
}

export interface Socials {
    facebook?: string;
    twitter?: string;
    instagram?: string;
    linkedin?: string;
    youtube?: string;
    discord?: string;
    github?: string;
}

export default interface Settings extends WidgetDefaultSettings {
    title?: string;
    subtitle?: string;
    sections?: Section[];
    titleFontSize?: number;
    subtitleFontSize?: number;
    sectionHeaderFontSize: "font-normal" | "font-semibold" | "font-medium";
    socials?: Socials;
    socialIconsSize?: number;
    /** Its own colours and picture; none: the theme's. */
    look?: FooterLook;
}
