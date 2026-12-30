import { Kind, parse, visit } from "graphql";

/**
 * Limits on a request to the data interface, so one request cannot be made to do thousands of requests' work, and so
 * visitors are not handed a description of everything it can be asked. Returns why a request is refused, or null.
 * (A request that cannot be read at all is left to GraphQL, which says what is wrong with it.)
 */
const MAX_LENGTH = 200_000;
const MAX_ALIASES = 60;
const MAX_FIELDS = 3000;
const MAX_FRAGMENT_USES = 200;
const MAX_DEPTH = 20;
const TOO_MUCH = "This request asks for too much at once.";

export function queryRefusal(query: unknown, signedIn: boolean): string | null {
    if (typeof query !== "string") return null;
    if (query.length > MAX_LENGTH) return TOO_MUCH;
    let document;
    try {
        document = parse(query, { maxTokens: 40_000 });
    } catch (e: any) {
        return /token/i.test(e?.message || "") ? TOO_MUCH : null;
    }
    let aliases = 0;
    let fields = 0;
    let spreads = 0;
    let depth = 0;
    let deepest = 0;
    let describes = false;
    visit(document, {
        [Kind.FIELD]: (node) => {
            fields++;
            if (node.alias) aliases++;
            if (node.name.value === "__schema" || node.name.value === "__type") {
                describes = true;
            }
        },
        [Kind.FRAGMENT_SPREAD]: () => {
            spreads++;
        },
        [Kind.SELECTION_SET]: {
            enter: () => {
                deepest = Math.max(deepest, ++depth);
            },
            leave: () => {
                depth--;
            },
        },
    });
    if (
        aliases > MAX_ALIASES ||
        fields > MAX_FIELDS ||
        spreads > MAX_FRAGMENT_USES ||
        deepest > MAX_DEPTH
    ) {
        return TOO_MUCH;
    }
    if (describes && !signedIn) return "This is not available.";
    return null;
}
