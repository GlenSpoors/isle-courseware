import { ReactNode, isValidElement } from "react";
import { Sheet, SheetContent, SheetTrigger } from "./components/ui/sheet";
import { cn } from "./lib/utils";
import type { ThemeStyle } from "@courselit/page-models";

interface DrawerProps {
    trigger: ReactNode;
    children: ReactNode;
    side?: "left" | "right" | "top" | "bottom";
    open: boolean;
    setOpen: (open: boolean) => void;
    style?: React.CSSProperties;
    className?: string;
    theme?: ThemeStyle;
}

export function Drawer({
    trigger,
    children,
    side = "left",
    open,
    setOpen,
    style,
    className = "",
    theme,
}: DrawerProps) {
    const classes = cn(
        // Base styles
        "courselit-theme",
        className,
    );

    return (
        <Sheet open={open} onOpenChange={setOpen}>
            {/* An element is itself the trigger: wrapping it would put the menu's state on a plain span. */}
            <SheetTrigger asChild>
                {isValidElement(trigger) ? trigger : <span>{trigger}</span>}
            </SheetTrigger>
            <SheetContent side={side} style={style} className={classes}>
                {children}
            </SheetContent>
        </Sheet>
    );
}
