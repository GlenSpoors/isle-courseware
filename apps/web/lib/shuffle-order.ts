/** The order the album player goes through its tracks when shuffled: every track once. `first` (a track number) starts it. */
export function shuffled(count: number, first?: number, random: () => number = Math.random): number[] {
    const order = Array.from({ length: count }, (_, i) => i).filter((i) => i !== first);
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    return first === undefined || first < 0 || first >= count ? order : [first, ...order];
}

/** Someone picked `track` themselves: it is heard now, and the rest of the order goes on after it. */
export function pickedNow(order: number[], current: number, track: number): number[] {
    if (track === current) return order;
    const rest = order.filter((i) => i !== track);
    rest.splice(rest.indexOf(current) + 1, 0, track);
    return rest;
}
