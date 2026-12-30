/**
 * Turns a ProseMirror / TipTap document (what blog posts are stored as) into Markdown
 * for the email text block. Text is carried over exactly; nothing is reworded.
 * Unknown nodes are skipped, but their text children are kept.
 */
type PMNode = {
    type?: string;
    text?: string;
    attrs?: Record<string, any>;
    marks?: { type: string; attrs?: Record<string, any> }[];
    content?: PMNode[];
};

const escapeLinkText = (s: string) => s.replace(/([\[\]])/g, "\\$1");

function inline(node: PMNode): string {
    if (node.type === "hardBreak") return "  \n";
    if (node.type === "image") {
        const src = node.attrs?.src;
        return src ? `![${node.attrs?.alt || ""}](${src})` : "";
    }
    if (node.type !== "text" || typeof node.text !== "string") {
        return (node.content || []).map(inline).join("");
    }
    let out = node.text;
    // keep leading/trailing spaces outside the marks so Markdown still reads them
    const lead = out.match(/^\s*/)![0];
    const trail = out.match(/\s*$/)![0];
    let core = out.trim();
    if (!core) return out;
    for (const mark of node.marks || []) {
        if (mark.type === "bold") core = `**${core}**`;
        else if (mark.type === "italic") core = `*${core}*`;
        else if (mark.type === "strike") core = `~~${core}~~`;
        else if (mark.type === "code") core = "`" + core + "`";
        else if (mark.type === "link" && mark.attrs?.href)
            core = `[${escapeLinkText(core)}](${mark.attrs.href})`;
    }
    return lead + core + trail;
}

function blocks(nodes: PMNode[] | undefined, indent = ""): string[] {
    const out: string[] = [];
    for (const node of nodes || []) {
        switch (node.type) {
            case "paragraph": {
                const text = (node.content || []).map(inline).join("");
                if (text.trim()) out.push(indent + text);
                break;
            }
            case "heading": {
                const level = Math.min(Math.max(node.attrs?.level || 2, 1), 6);
                const text = (node.content || []).map(inline).join("");
                if (text.trim()) out.push(`${"#".repeat(level)} ${text}`);
                break;
            }
            case "bulletList":
            case "orderedList": {
                const items = (node.content || []).map((item, i) => {
                    const marker =
                        node.type === "orderedList" ? `${i + 1}.` : "-";
                    const inner = blocks(item.content, indent + "  ");
                    const [first = "", ...rest] = inner.map((s) =>
                        s.replace(/^\s+/, ""),
                    );
                    return [`${indent}${marker} ${first}`, ...rest.map((r) => `${indent}  ${r}`)].join("\n");
                });
                if (items.length) out.push(items.join("\n"));
                break;
            }
            case "blockquote": {
                const inner = blocks(node.content).join("\n\n");
                if (inner)
                    out.push(
                        inner
                            .split("\n")
                            .map((l) => `> ${l}`)
                            .join("\n"),
                    );
                break;
            }
            case "codeBlock": {
                const text = (node.content || []).map((c) => c.text || "").join("");
                if (text) out.push("```\n" + text + "\n```");
                break;
            }
            case "horizontalRule":
                out.push("---");
                break;
            case "image": {
                const text = inline(node);
                if (text) out.push(text);
                break;
            }
            default:
                out.push(...blocks(node.content, indent));
        }
    }
    return out;
}

export function proseMirrorToMarkdown(doc: unknown): string {
    let parsed: PMNode | null = null;
    if (typeof doc === "string") {
        try {
            parsed = JSON.parse(doc);
        } catch {
            return doc;
        }
    } else if (doc && typeof doc === "object") {
        parsed = doc as PMNode;
    }
    if (!parsed) return "";
    return blocks(parsed.content).join("\n\n");
}
