import {
    Alignment,
    TextEditorContent,
    WidgetDefaultSettings,
} from "@courselit/common-models";

export default interface Settings extends WidgetDefaultSettings {
    title: string;
    description: TextEditorContent;
    headerAlignment: Alignment;
    openByDefault?: boolean;
    /** Write the description here; off (the default) shows the product's own description from its Manage page. */
    customDescription?: boolean;
    /** Write the content list here; off (the default) lists the product's real files and their names. */
    customContent?: boolean;
    contentText?: TextEditorContent;
    cssId?: string;
}
