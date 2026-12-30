import { checkIfAuthenticated } from "../../lib/graphql";
import DomainModel from "@models/Domain";
import { responses } from "../../config/strings";
import constants from "../../config/constants";
import GQLContext from "../../models/GQLContext";
import { checkPermission } from "@courselit/utils";
import UserThemeModel from "@/models/UserTheme";
import { themes as SystemThemes } from "@courselit/page-primitives";
import { ThemeStyle } from "@courselit/page-models";
import { UITheme } from "@models/UITheme";
import { invalidateDomainCache } from "@/lib/domain-cache";
import CourseModel from "@models/Course";
import {
    applySimpleTheme,
    checkSimpleTheme,
    type SimpleTheme,
} from "@/lib/simple-theme";
import { THEME_PRESETS } from "@/lib/theme-presets";

const { permissions } = constants;

function getSystemTheme(themeId: string) {
    const theme = SystemThemes.find((theme) => theme.id === themeId);

    if (theme) {
        return {
            themeId: theme.id,
            name: theme.name,
            theme: theme.theme,
            draftTheme: theme.theme,
        };
    }

    return null;
}

export const getTheme = async (
    ctx: GQLContext,
    themeId?: string,
): Promise<UITheme> => {
    if (!themeId) {
        const defaultThemeId = ctx.subdomain.themeId || "classic";
        let theme: any = await UserThemeModel.findOne(
            {
                themeId: defaultThemeId,
                domain: ctx.subdomain._id,
            },
            {
                themeId: 1,
                name: 1,
                theme: 1,
                draftTheme: 1,
            },
        ).lean();

        if (!theme) {
            theme = getSystemTheme(defaultThemeId);
        }

        return formatTheme(theme);
    }

    const systemTheme = getSystemTheme(themeId);
    if (systemTheme) {
        return formatTheme(systemTheme);
    }

    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageSite])) {
        throw new Error(responses.action_not_allowed);
    }

    const theme: any = await UserThemeModel.findOne(
        {
            domain: ctx.subdomain._id,
            themeId,
        },
        {
            themeId: 1,
            name: 1,
            theme: 1,
            draftTheme: 1,
        },
    ).lean();

    if (!theme) {
        throw new Error(responses.item_not_found);
    }

    return formatTheme(theme);
};

export const updateDraftTheme = async (
    themeId: string,
    ctx: GQLContext,
    colors?: ThemeStyle["colors"],
    typography?: ThemeStyle["typography"],
    interactives?: ThemeStyle["interactives"],
    structure?: ThemeStyle["structure"],
): Promise<UITheme> => {
    checkIfAuthenticated(ctx);

    if (!checkPermission(ctx.user.permissions, [permissions.manageSettings])) {
        throw new Error(responses.action_not_allowed);
    }

    const systemTheme = getSystemTheme(themeId);

    let theme;
    if (systemTheme) {
        const existingChildren = await UserThemeModel.find({
            parentThemeId: systemTheme.themeId,
        });
        theme = await UserThemeModel.create({
            domain: ctx.subdomain._id,
            name: `${systemTheme.name} - Copy ${existingChildren.length + 1}`,
            parentThemeId: systemTheme.themeId,
            userId: ctx.user.userId,
            theme: systemTheme.theme,
            draftTheme: systemTheme.theme,
        });
        // ctx.subdomain.themeId = theme.themeId;
    } else {
        theme = await UserThemeModel.findOne({
            domain: ctx.subdomain._id,
            themeId,
        });
    }

    if (colors) {
        theme.draftTheme.colors.light = JSON.parse(
            JSON.stringify(colors.light),
        );
        theme.draftTheme.colors.dark = JSON.parse(JSON.stringify(colors.dark));
    }

    if (typography) {
        theme.draftTheme.typography = JSON.parse(JSON.stringify(typography));
    }

    if (interactives) {
        theme.draftTheme.interactives = JSON.parse(
            JSON.stringify(interactives),
        );
    }

    if (structure) {
        theme.draftTheme.structure = JSON.parse(JSON.stringify(structure));
    }

    await theme.save();
    await DomainModel.findOneAndUpdate(
        { _id: ctx.subdomain._id },
        { $set: { lastEditedThemeId: theme.themeId } },
    );

    return formatTheme(theme);
};

export const getThemes = async (
    ctx: GQLContext,
): Promise<{
    system: UITheme[];
    custom: UITheme[];
}> => {
    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageSite])) {
        throw new Error(responses.action_not_allowed);
    }

    let userThemes: any = await UserThemeModel.find(
        {
            domain: ctx.subdomain._id,
        },
        {
            themeId: 1,
            name: 1,
            theme: 1,
            draftTheme: 1,
        },
    );

    userThemes = userThemes.map(formatTheme);

    const systemThemes = SystemThemes.map((theme) => ({
        themeId: theme.id,
        name: theme.name,
        theme: theme.theme,
        draftTheme: theme.theme,
    }));

    return {
        system: systemThemes,
        custom: userThemes,
    };
};

export const publishTheme = async (themeId: string, ctx: GQLContext) => {
    let theme: any = getSystemTheme(themeId);
    if (theme) {
        return formatTheme(theme);
    }

    theme = await UserThemeModel.findOne({
        domain: ctx.subdomain._id,
        themeId,
    });

    if (!theme) {
        throw new Error(responses.theme_not_installed);
    }

    theme.theme = theme.draftTheme;
    await theme.save();

    return formatTheme(theme);
};

export const switchTheme = async (themeId: string, ctx: GQLContext) => {
    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageSite])) {
        throw new Error(responses.action_not_allowed);
    }

    let theme: any = getSystemTheme(themeId);
    if (!theme) {
        theme = await publishTheme(themeId, ctx);
    }

    await DomainModel.findOneAndUpdate(
        { _id: ctx.subdomain._id },
        { $set: { themeId, lastEditedThemeId: themeId } },
    );

    invalidateDomainCache(ctx.subdomain.name);

    return formatTheme(theme);
};

function formatTheme(theme: any) {
    return {
        themeId: theme.themeId,
        name: theme.name,
        theme: theme.theme,
        draftTheme: theme.draftTheme,
    };
}

// ---- Themes for the whole site, brands and products ----------------------------------

function mustManageSite(ctx: GQLContext) {
    checkIfAuthenticated(ctx);
    if (!checkPermission(ctx.user.permissions, [permissions.manageSite])) {
        throw new Error(responses.action_not_allowed);
    }
}

const isDuplicate = (err: any) => err?.code === 11000;

async function styleOf(themeId: string, ctx: GQLContext) {
    const system = getSystemTheme(themeId);
    if (system) return { style: system.theme as ThemeStyle, parent: system.themeId };
    const custom: any = await UserThemeModel.findOne({
        domain: ctx.subdomain._id,
        themeId,
    }).lean();
    if (!custom) throw new Error(responses.item_not_found);
    return { style: custom.draftTheme as ThemeStyle, parent: custom.themeId };
}

async function themeExists(themeId: string, ctx: GQLContext) {
    if (getSystemTheme(themeId)) return true;
    return !!(await UserThemeModel.exists({
        domain: ctx.subdomain._id,
        themeId,
    }));
}

/** A new custom theme: a copy of a base theme with a simple description applied on top. */
export const createTheme = async (
    name: string,
    baseThemeId: string,
    simple: SimpleTheme,
    ctx: GQLContext,
) => {
    mustManageSite(ctx);
    const clean = String(name ?? "").trim().slice(0, 80);
    if (!clean) throw new Error("Give the theme a name.");
    const problem = checkSimpleTheme(simple);
    if (problem) throw new Error(problem);
    const { style, parent } = await styleOf(baseThemeId || "classic", ctx);
    const built = applySimpleTheme(style, simple);
    try {
        const theme = await UserThemeModel.create({
            domain: ctx.subdomain._id,
            name: clean,
            parentThemeId: parent,
            userId: ctx.user.userId,
            theme: built,
            draftTheme: built,
        });
        return formatTheme(theme);
    } catch (err: any) {
        if (isDuplicate(err)) {
            throw new Error("A theme with that name already exists.");
        }
        throw err;
    }
};

/** Changes a custom theme's colours and fonts and publishes it straight away. */
export const updateSimpleTheme = async (
    themeId: string,
    simple: SimpleTheme,
    ctx: GQLContext,
) => {
    mustManageSite(ctx);
    const problem = checkSimpleTheme(simple);
    if (problem) throw new Error(problem);
    if (getSystemTheme(themeId)) {
        throw new Error("The built-in themes can't be changed. Make your own copy first.");
    }
    const theme: any = await UserThemeModel.findOne({
        domain: ctx.subdomain._id,
        themeId,
    });
    if (!theme) throw new Error(responses.item_not_found);
    const built = JSON.parse(JSON.stringify(applySimpleTheme(theme.draftTheme, simple)));
    theme.draftTheme = built;
    theme.theme = built;
    theme.updatedAt = new Date();
    await theme.save();
    invalidateDomainCache(ctx.subdomain.name);
    return formatTheme(theme);
};

export const renameTheme = async (themeId: string, name: string, ctx: GQLContext) => {
    mustManageSite(ctx);
    const clean = String(name ?? "").trim().slice(0, 80);
    if (!clean) throw new Error("Give the theme a name.");
    const theme: any = await UserThemeModel.findOne({ domain: ctx.subdomain._id, themeId });
    if (!theme) throw new Error(responses.item_not_found);
    theme.name = clean;
    try {
        await theme.save();
    } catch (err: any) {
        if (isDuplicate(err)) throw new Error("A theme with that name already exists.");
        throw err;
    }
    return formatTheme(theme);
};

/** Where a theme is used: the site, brands, products. */
async function usesOf(themeId: string, ctx: GQLContext) {
    const domain: any = await DomainModel.findById(ctx.subdomain._id).lean();
    const uses: string[] = [];
    if (domain?.themeId === themeId) uses.push("the whole site");
    for (const [brand, id] of Object.entries(domain?.brandThemes ?? {})) {
        if (id === themeId) uses.push(`the brand ${brand}`);
    }
    const products: any[] = await (CourseModel as any)
        .find({ domain: ctx.subdomain._id, themeId }, { title: 1 })
        .lean();
    for (const product of products) uses.push(`the product ${product.title}`);
    return uses;
}

export const deleteTheme = async (themeId: string, ctx: GQLContext) => {
    mustManageSite(ctx);
    if (getSystemTheme(themeId)) throw new Error("The built-in themes can't be removed.");
    const uses = await usesOf(themeId, ctx);
    if (uses.length) {
        throw new Error(`This theme is in use by ${uses.join(", ")}. Choose another theme there first.`);
    }
    const result = await UserThemeModel.deleteOne({ domain: ctx.subdomain._id, themeId });
    if (!result.deletedCount) throw new Error(responses.item_not_found);
    return { deleted: true };
};

export const getBrandThemes = async (ctx: GQLContext) => {
    mustManageSite(ctx);
    const domain: any = await DomainModel.findById(ctx.subdomain._id).lean();
    return { siteThemeId: domain?.themeId || "classic", brandThemes: domain?.brandThemes ?? {} };
};

export const setBrandThemes = async (
    brandThemes: Record<string, string>,
    ctx: GQLContext,
) => {
    mustManageSite(ctx);
    const clean: Record<string, string> = {};
    for (const [brand, themeId] of Object.entries(brandThemes ?? {})) {
        const name = String(brand).trim();
        if (!name || !themeId) continue;
        if (!(await themeExists(String(themeId), ctx))) {
            throw new Error(`The theme chosen for ${name} no longer exists.`);
        }
        clean[name] = String(themeId);
    }
    await DomainModel.findOneAndUpdate(
        { _id: ctx.subdomain._id },
        { $set: { brandThemes: clean } },
    );
    invalidateDomainCache(ctx.subdomain.name);
    return { brandThemes: clean };
};

export const getThemePresets = async (ctx: GQLContext) => {
    mustManageSite(ctx);
    return THEME_PRESETS;
};

/** Adds the ready-made themes that are not there yet, and gives each brand its theme if it has none. */
export const addPresetThemes = async (ids: string[] | undefined, ctx: GQLContext) => {
    mustManageSite(ctx);
    const wanted = THEME_PRESETS.filter((p) => !ids?.length || ids.includes(p.id));
    const created: string[] = [];
    const brandThemes: Record<string, string> = {};
    const domain: any = await DomainModel.findById(ctx.subdomain._id).lean();
    const current: Record<string, string> = { ...(domain?.brandThemes ?? {}) };
    for (const preset of wanted) {
        let theme: any = await UserThemeModel.findOne({ domain: ctx.subdomain._id, name: preset.name }).lean();
        if (!theme) {
            const made = await createTheme(preset.name, "classic", preset.theme, ctx);
            theme = { themeId: made.themeId };
            created.push(preset.name);
        }
        if (preset.brand && !current[preset.brand]) brandThemes[preset.brand] = theme.themeId;
    }
    if (Object.keys(brandThemes).length) {
        await DomainModel.findOneAndUpdate(
            { _id: ctx.subdomain._id },
            { $set: { brandThemes: { ...current, ...brandThemes } } },
        );
        invalidateDomainCache(ctx.subdomain.name);
    }
    return { created, brandsAssigned: Object.keys(brandThemes) };
};

/**
 * The theme a product should be shown in: its own, else its brand's, else the site's.
 * Public: it carries only colours and fonts.
 */
export const getProductTheme = async (courseId: string, ctx: GQLContext) => {
    const course: any = await (CourseModel as any)
        .findOne({ domain: ctx.subdomain._id, courseId }, { themeId: 1, brand: 1 })
        .lean();
    if (!course) throw new Error(responses.item_not_found);
    const domain: any = await DomainModel.findById(ctx.subdomain._id).lean();
    const siteId = domain?.themeId || "classic";
    const wanted = course.themeId || (course.brand && domain?.brandThemes?.[course.brand]) || siteId;

    return resolveTheme([wanted, siteId, "classic"], ctx);
};

/** The theme for a brand's own listing page (brand's theme, else the site's). Public. */
export const getBrandTheme = async (brand: string, ctx: GQLContext) => {
    const domain: any = await DomainModel.findById(ctx.subdomain._id).lean();
    const siteId = domain?.themeId || "classic";
    const wanted = domain?.brandThemes?.[String(brand).trim()] || siteId;
    return resolveTheme([wanted, siteId, "classic"], ctx);
};

const resolveTheme = async (ids: string[], ctx: GQLContext) => {
    for (const id of ids) {
        const system = getSystemTheme(id);
        if (system) return formatTheme(system);
        const custom: any = await UserThemeModel.findOne(
            { domain: ctx.subdomain._id, themeId: id },
            { themeId: 1, name: 1, theme: 1, draftTheme: 1 },
        ).lean();
        if (custom) return formatTheme(custom);
    }
    throw new Error(responses.item_not_found);
};
