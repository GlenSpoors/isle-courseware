/** Labels for what a product is (Constants.ProductKind), in the order they are offered. */
export const PRODUCT_KINDS: { value: string; label: string }[] = [
    { value: "course", label: "Course" },
    { value: "album", label: "Music" },
    { value: "book", label: "Book" },
    { value: "game", label: "Game" },
    { value: "art", label: "Art" },
    { value: "software", label: "Software" },
    { value: "download", label: "Download" },
];

/** The kind of a product; one without a kind is a course, or a download if it is media. */
export function kindOf(product: { kind?: string; type?: string }): string {
    if (product.kind) return product.kind;
    return product.type?.toLowerCase() === "media" ? "download" : "course";
}

/** Everything except a course is media: it opens straight to its content, with no start page or "completed" step, and holds items, not lessons. */
export function isMedia(product: { kind?: string; type?: string }): boolean {
    return kindOf(product) !== "course";
}

export function kindLabel(kind: string): string {
    return PRODUCT_KINDS.find((item) => item.value === kind)?.label ?? kind;
}

/** "courses", "albums", "art", "software"… for sentences and headings. */
export const kindPlural = (kind: string): string => {
    const word = kindLabel(kind).toLowerCase();
    return kind === "art" || kind === "software" || kind === "album" ? word : `${word}s`;
};

/** What a kind of product is called to the person making it, and which facts it has. */
export interface KindConfig {
    // Heading for the description box (it is the blurb on the shop page).
    descriptionLabel: string;
    // Labels for the facts that make sense; a missing one is not offered.
    facts: Partial<
        Record<
            "by" | "publisher" | "year" | "isbn" | "pages" | "language" | "genre",
            string
        >
    >;
    // Heading for the long free text (liner notes, about the work…).
    notesLabel: string;
    // Heading for the extra pictures; none means this kind has no extra pictures box.
    photosLabel?: string;
    // The word for "About this …".
    aboutLabel: string;
    // The button at the bottom of the About page that goes into the work.
    enterLabel: string;
}

export const KIND_CONFIG: Record<string, KindConfig> = {
    book: {
        descriptionLabel: "Blurb",
        facts: {
            by: "Author",
            publisher: "Publisher",
            year: "Year published",
            isbn: "ISBN",
            pages: "Pages",
            language: "Language",
            genre: "Genre",
        },
        notesLabel: "About the author, acknowledgements",
        photosLabel: "Back cover and other pictures",
        aboutLabel: "About this book",
        enterLabel: "Start Reading",
    },
    album: {
        descriptionLabel: "About this album",
        facts: {
            by: "Artist",
            publisher: "Label",
            year: "Year released",
            genre: "Genre",
            language: "Language",
        },
        notesLabel: "Liner notes and credits",
        photosLabel: "Album photos",
        aboutLabel: "About this album",
        enterLabel: "Listen to Album",
    },
    art: {
        descriptionLabel: "About this work",
        facts: {
            by: "Artist",
            year: "Year",
            genre: "Medium",
        },
        notesLabel: "Artist statement",
        photosLabel: "Other pictures",
        aboutLabel: "About this work",
        enterLabel: "View Gallery",
    },
    game: {
        descriptionLabel: "Description",
        facts: { by: "Developer", year: "Year", genre: "Genre" },
        notesLabel: "Notes and credits",
        photosLabel: "Screenshots",
        aboutLabel: "About this game",
        enterLabel: "Download Game",
    },
    download: {
        descriptionLabel: "Description",
        facts: { by: "Made by", year: "Year" },
        notesLabel: "Notes",
        photosLabel: "Pictures",
        aboutLabel: "About this download",
        enterLabel: "View Download",
    },
    software: {
        descriptionLabel: "Description",
        facts: { by: "Developer", year: "Year", genre: "Platform" },
        notesLabel: "Notes and credits",
        photosLabel: "Screenshots",
        aboutLabel: "About this software",
        enterLabel: "Download Software",
    },
};

export const configFor = (kind: string): KindConfig | undefined =>
    KIND_CONFIG[kind];

/** The kinds a person can choose when making a new product, with what each is for. */
export const NEW_PRODUCT_KINDS: { value: string; label: string; hint: string }[] = [
    { value: "course", label: "Course", hint: "Sessions, activities, progress and certificates." },
    { value: "album", label: "Album", hint: "Tracks, cover and album photos, liner notes, lyrics." },
    { value: "book", label: "Book", hint: "Blurb, cover, e-book files to read or download." },
    { value: "art", label: "Art", hint: "Pictures, each with a title and description." },
    { value: "game", label: "Game", hint: "A playable web page or a download." },
    { value: "software", label: "Software", hint: "Downloads, versions and notes." },
    { value: "download", label: "Download", hint: "One or more files to download." },
];

/** What one thing inside a product is called: a lesson in a course; an item of media goes by what it is (a track on an album, a file). */
export const itemWordFor = (kind: string): string =>
    ({
        course: "lesson",
        album: "track",
        book: "file",
        art: "artwork",
        game: "item",
        software: "item",
        download: "file",
    })[kind] ?? "item";

export const capitalWord = (word: string): string =>
    word.charAt(0).toUpperCase() + word.slice(1);
