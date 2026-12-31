import type { Collection } from "mongodb";

/**
 * Media (albums, books, art…) used to be kept with the type "course" or "download". Gives what is already in the database its
 * own type, "media", each time the program starts; once done there is nothing left to change.
 */
export async function nameMedia(products: Pick<Collection, "updateMany">): Promise<number> {
    const old = { $in: ["course", "download"] };
    const asCourse = await products.updateMany({ type: "download", kind: "course" }, { $set: { type: "course" } });
    const withKind = await products.updateMany(
        { type: old, kind: { $exists: true, $nin: [null, "", "course"] } } as any,
        { $set: { type: "media" }, $unset: { certificate: "" } },
    );
    // Before there were kinds, a download was only known by its type.
    const without = await products.updateMany(
        { type: "download", kind: { $in: [null, ""] } } as any,
        { $set: { type: "media", kind: "download" }, $unset: { certificate: "" } },
    );
    return asCourse.modifiedCount + withKind.modifiedCount + without.modifiedCount;
}
