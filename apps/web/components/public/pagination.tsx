import {
    Pagination,
    PaginationContent,
    PaginationItem,
    PaginationNext,
    PaginationPrevious,
} from "@/components/ui/pagination";
import { ThemeContext } from "@components/contexts";
import { Caption, Text2 } from "@courselit/page-primitives";
import { useContext } from "react";

interface PaginationControlsProps {
    currentPage: number;
    totalPages: number;
    onPageChange: (page: number) => void;
    disabled?: boolean;
}

export function PaginationControls({
    currentPage,
    totalPages,
    onPageChange,
    disabled = false,
}: PaginationControlsProps) {
    const { theme: uiTheme } = useContext(ThemeContext);
    const { theme } = uiTheme;

    return (
        <Pagination>
            <PaginationContent className="flex items-center space-x-6">
                <PaginationItem>
                    <PaginationPrevious
                        href="#"
                        onClick={(e) => {
                            e.preventDefault();
                            if (!disabled && currentPage > 1)
                                onPageChange(currentPage - 1);
                        }}
                        aria-disabled={
                            disabled || currentPage === 1 || totalPages === 0
                                ? "true"
                                : undefined
                        }
                        className={
                            disabled || currentPage === 1 || totalPages === 0
                                ? "pointer-events-none opacity-50"
                                : ""
                        }
                    >
                        <Caption theme={theme}>Previous</Caption>
                    </PaginationPrevious>
                </PaginationItem>

                <li>
                    <Text2 theme={theme}>
                        {currentPage} of {totalPages}
                    </Text2>
                </li>

                <PaginationItem>
                    <PaginationNext
                        href="#"
                        onClick={(e) => {
                            e.preventDefault();
                            if (!disabled && currentPage < totalPages)
                                onPageChange(currentPage + 1);
                        }}
                        aria-disabled={
                            disabled ||
                            currentPage === totalPages ||
                            totalPages === 0
                                ? "true"
                                : undefined
                        }
                        className={
                            disabled ||
                            currentPage === totalPages ||
                            totalPages === 0
                                ? "pointer-events-none opacity-50"
                                : ""
                        }
                    >
                        <Caption theme={theme}>Next</Caption>
                    </PaginationNext>
                </PaginationItem>
            </PaginationContent>
        </Pagination>
    );
}
