/** The splash picture is left out when the same picture is already in the post's own text (it would show twice). */
export function pictureIsInText(file?: string | null, description?: string | null): boolean {
    if (!file || !description) return false;
    const id = /\/(?:p|i)\/([^/]+)\//.exec(file)?.[1];
    return description.includes(file.split("?")[0]) || (!!id && description.includes(`/${id}/`));
}

