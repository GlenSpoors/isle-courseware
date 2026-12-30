import { useState, useRef, useEffect } from "react";
import { Upload as TUSUpload, UploadOptions } from "tus-js-client";

interface UseMediaLitProps {
    signatureEndpoint: string;
    access: any;
    chunkSize?: number;
    onUploadComplete?: (media: Record<string, string>) => void;
    onUploadError?: (error: Error) => void;
}

export function useMediaLit({
    signatureEndpoint,
    access,
    chunkSize,
    onUploadComplete,
    onUploadError,
}: UseMediaLitProps) {
    const [isUploading, setIsUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [file, setFile] = useState<File | null>(null);
    const uploadRef = useRef<TUSUpload | null>(null);

    const getSignature = async (): Promise<{
        signature?: string;
        endpoint?: string;
    }> => {
        const res = await fetch(signatureEndpoint, { method: "POST" });
        if (!res.ok) return {};
        return res.json();
    };

    // A WAV is made into an MP3 first, with the owner's choices (Isle Courseware's /api/media/to-mp3, beside the signature
    // address); only the MP3 goes to the file store. The answer 204 means conversion is switched off: the WAV goes as it is.
    // A WAV meant for downloading goes inside a .zip, which is never converted.
    const isWav = (f: File) => /\.wav$/i.test(f.name) || /^audio\/(x-|vnd\.)?wave?$/i.test(f.type);
    const toMp3 = (f: File): Promise<File> =>
        new Promise((resolve, reject) => {
            const url = signatureEndpoint.replace(/\/presigned$/, "/to-mp3");
            if (url === signatureEndpoint || !isWav(f)) return resolve(f);
            const xhr = new XMLHttpRequest();
            xhr.open("POST", url);
            xhr.responseType = "blob";
            xhr.setRequestHeader("content-type", "audio/wav");
            xhr.upload.onprogress = (e) => e.lengthComputable && setUploadProgress((e.loaded / e.total) * 100);
            xhr.onload = async () => {
                if (xhr.status === 204) return resolve(f);
                if (xhr.status === 200) {
                    const name = f.name.replace(/\.wave?$/i, "") + ".mp3";
                    return resolve(new File([xhr.response], name, { type: "audio/mpeg" }));
                }
                let message = `Could not make an MP3 of ${f.name}.`;
                try {
                    message = JSON.parse(await (xhr.response as Blob).text()).message || message;
                } catch {}
                reject(new Error(message));
            };
            xhr.onerror = () => reject(new Error(`Could not send ${f.name} to be made into an MP3.`));
            xhr.send(f);
        });

    const uploadFile = (
        original: File,
        metadata: Record<string, any> = {},
    ): Promise<Record<string, string>> => {
        setFile(original);
        setIsUploading(true);
        setUploadProgress(0);

        return new Promise<Record<string, string>>((resolve, reject) => {
            let fileToUpload = original;
            toMp3(original)
                .then((f) => {
                    fileToUpload = f;
                    setFile(f);
                    setUploadProgress(0);
                    return getSignature();
                })
                .then(({ signature, endpoint }) => {
                    if (!signature || !endpoint) {
                        const err = new Error("Failed to obtain signature");
                        setIsUploading(false);
                        onUploadError?.(err);
                        return reject(err);
                    }

                    const uploadUrl = `${endpoint}/media/create/resumable`;

                    const tusOptions: UploadOptions = {
                        endpoint: uploadUrl,
                        removeFingerprintOnSuccess: true,
                        retryDelays: [0, 3000, 5000],
                        headers: {
                            "x-medialit-signature": signature,
                        },
                        metadata: {
                            fileName: fileToUpload.name,
                            mimeType: fileToUpload.type,
                            access,
                            ...metadata,
                        },
                        onProgress: (bytesUploaded, bytesTotal) => {
                            const percentage =
                                (bytesUploaded / bytesTotal) * 100;
                            setUploadProgress(percentage);
                        },
                        onError: (error) => {
                            setIsUploading(false);
                            onUploadError?.(error);
                            reject(error);
                        },
                        onSuccess: (payload) => {
                            const mediaString =
                                payload.lastResponse.getHeader("Media");
                            const media: Record<string, string> = mediaString
                                ? JSON.parse(mediaString)
                                : null;
                            if (media) {
                                delete media.group;
                                onUploadComplete?.(media);
                                resolve(media);
                            }
                            setIsUploading(false);
                            setUploadProgress(100);
                            setFile(null);
                        },
                    };
                    if (chunkSize) {
                        tusOptions.chunkSize = chunkSize;
                    }

                    const upload = new TUSUpload(fileToUpload, tusOptions);
                    uploadRef.current = upload;

                    upload.findPreviousUploads().then((previous) => {
                        if (previous.length) {
                            upload.resumeFromPreviousUpload(previous[0]);
                        }

                        upload.start();
                    });
                })
                .catch((err) => {
                    setIsUploading(false);
                    onUploadError?.(err);
                    reject(err);
                });
        });
    };

    const abortUpload = () => {
        if (uploadRef.current) {
            uploadRef.current.abort();
            uploadRef.current = null;
        }
        setIsUploading(false);
    };

    useEffect(() => abortUpload, []);

    return {
        file,
        isUploading,
        uploadProgress,
        uploadFile,
        cancelUpload: abortUpload,
    };
}
