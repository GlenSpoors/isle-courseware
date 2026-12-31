import { AppWindow, BookOpen, FileDown, Gamepad2, GraduationCap, Music, Palette } from "lucide-react";

/** The icon for a kind of product: book, album (music), art, game, software, download, course. */
export function kindIcon(kind: string, cls = "h-4 w-4 shrink-0") {
    switch (kind) {
        case "album":
            return <Music className={cls} />;
        case "art":
            return <Palette className={cls} />;
        case "game":
            return <Gamepad2 className={cls} />;
        case "software":
            return <AppWindow className={cls} />;
        case "download":
            return <FileDown className={cls} />;
        case "course":
            return <GraduationCap className={cls} />;
        default:
            return <BookOpen className={cls} />;
    }
}
