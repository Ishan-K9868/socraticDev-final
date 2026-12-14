export const JARGON_WORDS = [
    'algorithm', 'recursion', 'recursive', 'iterate', 'iteration', 'loop',
    'function', 'method', 'parameter', 'argument', 'variable', 'constant',
    'array', 'list', 'dictionary', 'hash', 'object', 'class', 'instance',
    'pointer', 'reference', 'memory', 'heap', 'stack', 'allocation',
    'async', 'asynchronous', 'synchronous', 'callback', 'promise', 'await',
    'boolean', 'integer', 'float', 'string', 'type', 'interface',
    'compile', 'runtime', 'syntax', 'semantic', 'lexical', 'scope',
    'encapsulation', 'inheritance', 'polymorphism', 'abstraction',
    'api', 'endpoint', 'request', 'response', 'protocol', 'http',
    'database', 'query', 'schema', 'table', 'index', 'key',
    'binary', 'decimal', 'hexadecimal', 'bitwise', 'operator',
    'exception', 'error', 'throw', 'catch', 'try', 'finally',
    'thread', 'process', 'concurrent', 'parallel', 'mutex', 'lock'
];


function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

export function detectJargonWords(explanation: string, forbiddenWords: string[]): string[] {
    const allJargon = [...JARGON_WORDS, ...forbiddenWords.map((word) => word.toLowerCase())];
    const unique = new Set<string>();

    allJargon.forEach((jargon) => {
        const escaped = jargon.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\b${escaped}\\b`, 'i');
        if (regex.test(explanation)) {
            unique.add(jargon);
        }
    });

    return Array.from(unique);
}

export function calculateELI5ReadabilityScore(explanation: string): number {
    if (explanation.trim().length < 10) return 0;

    const sentences = explanation.split(/[.!?]+/).filter((sentence) => sentence.trim().length > 0);
    const words = explanation.split(/\s+/).filter((word) => word.length > 0);
    const syllables = words.reduce((count, word) => {
        const vowelGroups = word.toLowerCase().match(/[aeiouy]+/g) || [];
        return count + Math.max(1, vowelGroups.length);
    }, 0);

    if (sentences.length === 0 || words.length === 0) return 0;

    const avgWordsPerSentence = words.length / sentences.length;
    const avgSyllablesPerWord = syllables / words.length;
    const fleschScore = 206.835 - (1.015 * avgWordsPerSentence) - (84.6 * avgSyllablesPerWord);
    return clamp(fleschScore, 0, 100);
}
