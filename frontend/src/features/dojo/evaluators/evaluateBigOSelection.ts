export function normalizeComplexity(raw: string): string {
    return raw.replace(/\^2/g, '²').replace(/\^3/g, '³').replace(/\s+/g, ' ').trim();
}

export function evaluateBigOSelection(selected: string, expected: string): boolean {
    return normalizeComplexity(selected) === normalizeComplexity(expected);
}
