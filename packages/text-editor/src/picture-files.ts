/**
 * Pictures dragged in from the computer (or pasted): which files count, and making a large photo small enough to
 * upload, so a camera picture can simply be dropped into the text.
 */
const LONGEST_SIDE = 2400;
export const PICTURE_LIMIT = 2097152; // 2 MB, the same as the picture button's limit

export function picturesIn(data: DataTransfer | null | undefined): File[] {
    return Array.from(data?.files ?? []).filter((file) =>
        /^image\//.test(file.type),
    );
}

export async function fitPicture(
    file: File,
    limit: number = PICTURE_LIMIT,
): Promise<File> {
    // Animations and drawings cannot be redrawn without losing what they are: they go as they come.
    if (file.size <= limit || /gif|svg/.test(file.type)) return file;
    let bitmap: ImageBitmap;
    try {
        bitmap = await createImageBitmap(file);
    } catch {
        return file;
    }
    let side = LONGEST_SIDE;
    for (let attempt = 0; attempt < 5; attempt++, side *= 0.75) {
        const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas
            .getContext("2d")
            ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        // WebP keeps see-through parts.
        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/webp", 0.85),
        );
        if (blob && blob.size <= limit) {
            const extension = blob.type === "image/webp" ? "webp" : "png";
            return new File(
                [blob],
                `${file.name.replace(/\.[^.]+$/, "")}.${extension}`,
                { type: blob.type },
            );
        }
    }
    return file;
}
