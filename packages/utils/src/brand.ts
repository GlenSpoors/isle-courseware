// Someone who runs a changed copy sets SOURCE_URL to where its source is; SOURCE_VERSION is the commit it was built from
// (both when building: services/app/Dockerfile). Written out in full because the build puts the values in by name.
const repository = process.env.NEXT_PUBLIC_SOURCE_URL || "https://github.com/GlenSpoors/isle-courseware";
const version = process.env.NEXT_PUBLIC_SOURCE_VERSION || "";

/**
 * The one place that names this product. Rename the platform by changing `name`.
 * Everything user-visible (default site title, footer credit, emails, page titles)
 * reads from here. The "Remove branding" setting hides "Powered by"; the link to the source code
 * (SourceLink in the web app, and the footer block) always shows, because the licence (AGPL-3.0,
 * section 13) says everyone who uses the site over a network is offered it.
 */
export const BRAND = {
    name: "Isle Courseware",
    // Shown in "Powered by …" footers and emails.
    poweredBy: "Isle Courseware",
    // Where "Powered by" links to.
    url: repository,
    // Credit to the project this is built on.
    builtOn: "CourseLit",
    builtOnUrl: "https://github.com/codelitdev/courselit",
    // The source of the version that is running.
    sourceUrl: version ? `${repository}/tree/${version}` : repository,
} as const;
