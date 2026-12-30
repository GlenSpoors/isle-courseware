"use client";

import React, {
    FC,
    PropsWithChildren,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import type { JSONContent } from "@tiptap/core";
import { generateText } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import emptyDoc from "./empty-doc";
import { createExtensions } from "./extensions";
import Toolbar from "./toolbar";
import BubbleMenu from "./bubble-menu";
import ImageBubbleMenu from "./image-bubble-menu";
import ImageCropDialog from "./image-crop-dialog";
import type { ReactEditorProps } from "./types";
import { uploadImageToMediaLit } from "./file-upload-extention";
import { fitPicture, picturesIn } from "./picture-files";
import LibraryPicker, { useLibraryAllowed } from "./library-picker";

export interface EditorProps {
    onChange: (json: JSONContent) => void;
    showToolbar?: boolean;
    editable?: boolean;
    refresh?: number;
    url: string;
    initialContent?: ReactEditorProps["initialContent"];
    placeholder?: string;
    autoFocus?: boolean;
    imageSizeLimit?: number;
    onError?: (...args: any[]) => void;
    className?: string;
    editorClassName?: string;
}

interface EditorType extends FC<PropsWithChildren<EditorProps>> {
    getPlainText: (doc: JSONContent) => string;
    emptyDoc: JSONContent;
}

const Editor: EditorType = Object.assign(
    ({
        initialContent,
        onChange,
        placeholder,
        children,
        showToolbar = true,
        editable = true,
        refresh,
        url,
        autoFocus,
        imageSizeLimit,
        onError,
        className,
        editorClassName,
    }) => {
        const [isUploading, setIsUploading] = useState(false);
        const [uploadProblem, setUploadProblem] = useState("");
        // The editor is made once; it reaches the current upload function through this.
        const addPicturesRef = useRef<
            (files: File[], at?: number) => Promise<void>
        >(async () => {});
        const [cropping, setCropping] = useState<{
            src: string;
            name?: string;
        } | null>(null);
        const fileInputRef = useRef<HTMLInputElement | null>(null);
        const [libraryOpen, setLibraryOpen] = useState(false);
        const libraryAllowed = useLibraryAllowed(url, editable && showToolbar);
        const hasInteractedRef = useRef(false);
        const lastSerializedContentRef = useRef(
            JSON.stringify(initialContent ?? emptyDoc),
        );
        const refreshRef = useRef<EditorProps["refresh"]>(refresh);

        const extensions = useMemo(
            () => createExtensions({ placeholder }),
            [placeholder],
        );

        const changeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
        const wrapperRef = useRef<HTMLDivElement | null>(null);
        // Has the person done anything here? Opening a page can tidy the text by itself (a closing empty line,
        // say), and that is not something to save.
        const touchedRef = useRef(false);
        const touched = () => {
            touchedRef.current = true;
        };
        // A change waiting for its pause in typing; run at once when the editor is left (see onBlur).
        const pendingRef = useRef<(() => void) | null>(null);

        const editor = useEditor(
            {
                immediatelyRender: false,
                extensions,
                content: initialContent ?? emptyDoc,
                autofocus: autoFocus ? "end" : false,
                editable,
                editorProps: {
                    attributes: {
                        class: `tiptap-content ${editorClassName ?? ""}`,
                        "data-placeholder": placeholder ?? "",
                        // Screen readers need a name for the writing box.
                        "aria-label": placeholder || "Text editor",
                        "aria-multiline": "true",
                    },
                    // Pictures dragged in from the computer, or pasted, go into the text where they land.
                    handleDrop: (view, event, _slice, moved) => {
                        const files = picturesIn(event.dataTransfer);
                        if (moved || !view.editable || !files.length) {
                            return false;
                        }
                        event.preventDefault();
                        // Keep the drop here: a page around the editor must not take the file as well.
                        event.stopPropagation();
                        const at = view.posAtCoords({
                            left: event.clientX,
                            top: event.clientY,
                        })?.pos;
                        void addPicturesRef.current(files, at);
                        return true;
                    },
                    handlePaste: (view, event) => {
                        const files = picturesIn(event.clipboardData);
                        // Text copied from a page brings its own markup: leave that to the usual paste.
                        if (
                            !view.editable ||
                            !files.length ||
                            event.clipboardData?.getData("text/html")
                        ) {
                            return false;
                        }
                        event.preventDefault();
                        void addPicturesRef.current(files);
                        return true;
                    },
                },
                onUpdate: ({ editor: instance }) => {
                    if (changeTimeoutRef.current) {
                        clearTimeout(changeTimeoutRef.current);
                    }

                    pendingRef.current = () => {
                        pendingRef.current = null;
                        changeTimeoutRef.current = null;
                        hasInteractedRef.current = true;
                        onChange(instance.getJSON());
                    };
                    changeTimeoutRef.current = setTimeout(
                        () => pendingRef.current?.(),
                        1000,
                    );
                    // Deleting, dropping or placing a picture changes the text without the browser saying so:
                    // say it, so the page knows there is something to save.
                    if (touchedRef.current) {
                        wrapperRef.current?.dispatchEvent(
                            new Event("input", { bubbles: true }),
                        );
                    }
                },
                // Pressing Save leaves the editor first: hand over the last change before the button acts.
                onBlur: () => {
                    if (changeTimeoutRef.current) {
                        clearTimeout(changeTimeoutRef.current);
                        pendingRef.current?.();
                    }
                },
                onSelectionUpdate: ({ editor: instance }) => {
                    hasInteractedRef.current = true;
                },
            },
            [extensions],
        );
        useEffect(() => {
            return () => {
                if (changeTimeoutRef.current) {
                    clearTimeout(changeTimeoutRef.current);
                }
            };
        }, []);

        useEffect(() => {
            if (!editor) {
                return;
            }

            editor.setEditable(editable);
        }, [editor, editable]);

        useEffect(() => {
            if (!editor) {
                return;
            }

            const nextContent = initialContent ?? emptyDoc;
            const nextSerialized = JSON.stringify(nextContent);
            const refreshChanged = refreshRef.current !== refresh;

            if (refreshChanged) {
                refreshRef.current = refresh;
                hasInteractedRef.current = false;
                touchedRef.current = false;
                lastSerializedContentRef.current = nextSerialized;
                editor.commands.setContent(nextContent, {
                    emitUpdate: false,
                });
                return;
            }

            if (!hasInteractedRef.current) {
                if (lastSerializedContentRef.current !== nextSerialized) {
                    lastSerializedContentRef.current = nextSerialized;
                    editor.commands.setContent(nextContent, {
                        emitUpdate: false,
                    });
                }
                return;
            }

            lastSerializedContentRef.current = nextSerialized;
        }, [editor, initialContent, refresh]);

        const addPictures = useCallback(
            async (files: File[], at?: number) => {
                if (!editor) return;
                setUploadProblem("");
                setIsUploading(true);
                let position = at;
                for (const file of files) {
                    try {
                        const result = await uploadImageToMediaLit({
                            url,
                            file: await fitPicture(file, imageSizeLimit),
                            fileSizeLimit: imageSizeLimit,
                        });
                        if (!result.src) {
                            throw new Error("The upload did not finish");
                        }
                        const picture = {
                            type: "image",
                            attrs: {
                                src: result.src,
                                alt: file.name,
                                title: file.name,
                            },
                        };
                        const chain = editor.chain().focus();
                        if (position === undefined) {
                            chain.insertContent(picture).run();
                        } else {
                            chain
                                .insertContentAt(
                                    Math.min(
                                        position,
                                        editor.state.doc.content.size,
                                    ),
                                    picture,
                                )
                                .run();
                            // The next picture goes after this one.
                            position = editor.state.selection.to;
                        }
                    } catch (error: any) {
                        console.error("Image upload failed", error);
                        const message = `${file.name}: ${error?.message || "could not be uploaded"}`;
                        setUploadProblem(message);
                        onError?.(message);
                    }
                }
                setIsUploading(false);
            },
            [editor, url, imageSizeLimit, onError],
        );
        addPicturesRef.current = addPictures;

        const handleSelectFile = useCallback(
            (event: React.ChangeEvent<HTMLInputElement>) => {
                const files = event.target.files;
                if (!files || files.length === 0) {
                    return;
                }

                void addPictures([files[0]]);
                event.target.value = "";
            },
            [addPictures],
        );

        const openFileDialog = useCallback(() => {
            fileInputRef.current?.click();
        }, []);

        if (typeof window === "undefined") {
            return <></>;
        }

        return (
            <div
                ref={wrapperRef}
                onPointerDownCapture={touched}
                onKeyDownCapture={touched}
                onDropCapture={touched}
                onPasteCapture={touched}
                className={`tiptap-editor flex flex-col gap-4 border ${className ?? ""}`}
                // A picture dropped on the toolbar or the edge goes to the end of the text, instead of the
                // browser leaving the page to show the file.
                onDragOver={(event) => {
                    if (
                        editable &&
                        event.dataTransfer.types.includes("Files")
                    ) {
                        event.preventDefault();
                    }
                }}
                onDrop={(event) => {
                    const files = picturesIn(event.dataTransfer);
                    if (!editable || !files.length || !editor) return;
                    event.preventDefault();
                    event.stopPropagation();
                    void addPictures(files, editor.state.doc.content.size);
                }}
            >
                {editable && showToolbar && (
                    <div
                        className="sticky top-0 bg-background"
                        style={{
                            zIndex: 1,
                        }}
                    >
                        <Toolbar
                            editor={editor}
                            onRequestImageUpload={openFileDialog}
                            isUploadingImage={isUploading}
                            onRequestLibrary={
                                libraryAllowed
                                    ? () => setLibraryOpen(true)
                                    : undefined
                            }
                        />
                    </div>
                )}
                <div className="flex w-full justify-center">
                    <div
                        className={`flex w-full flex-col gap-4 ${
                            editorClassName?.includes("max-w-")
                                ? ""
                                : "max-w-3xl"
                        }`}
                    >
                        <EditorContent
                            editor={editor}
                            className={`${editorClassName ?? ""} ${editorClassName?.includes("min-h-") ? "" : "min-h-[200px]"}`}
                        />
                        {(isUploading || uploadProblem) && (
                            <p
                                role="status"
                                className={`px-2 text-sm ${isUploading ? "text-muted-foreground" : "text-red-500"}`}
                            >
                                {isUploading
                                    ? "Uploading picture…"
                                    : uploadProblem}
                            </p>
                        )}
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleSelectFile}
                        />
                        {children}
                        {editor && <BubbleMenu editor={editor} />}
                        {editor && (
                            <ImageBubbleMenu
                                editor={editor}
                                onCrop={() => {
                                    const attrs = editor.getAttributes("image");
                                    if (attrs?.src) {
                                        setCropping({
                                            src: attrs.src,
                                            name: attrs.title || attrs.alt,
                                        });
                                    }
                                }}
                            />
                        )}
                        {editor && libraryOpen && (
                            <LibraryPicker
                                url={url}
                                onClose={() => setLibraryOpen(false)}
                                onPick={({ src, alt }) => {
                                    editor
                                        .chain()
                                        .focus()
                                        .insertContent({
                                            type: "image",
                                            attrs: { src, alt, title: alt },
                                        })
                                        .run();
                                    setLibraryOpen(false);
                                }}
                            />
                        )}
                        {editor && cropping && (
                            <ImageCropDialog
                                src={cropping.src}
                                fileName={cropping.name}
                                onCancel={() => setCropping(null)}
                                onApply={async (file) => {
                                    const result = await uploadImageToMediaLit({
                                        url,
                                        file,
                                        fileSizeLimit: imageSizeLimit,
                                    });
                                    // Swap the picture; its place in the text is kept.
                                    editor
                                        .chain()
                                        .focus()
                                        .updateAttributes("image", {
                                            src: result.src,
                                            width: null,
                                            height: null,
                                        })
                                        .run();
                                    setCropping(null);
                                }}
                            />
                        )}
                    </div>
                </div>
            </div>
        );
    },
    {
        getPlainText: (doc: JSONContent) =>
            generateText(doc || emptyDoc, createExtensions()),
        emptyDoc,
    },
) as EditorType;

export default Editor;
