// A reconstruction puzzle, not a semantic checker. Preserve literals, case, operators and Python indentation.
export function evaluateTranslation(userSolution: string, expectedSolution: string) {
    const lines = (text: string) =>
        text
            .replace(/\r/g, '')
            .trimEnd()
            .split('\n')
            .map((l) => l.trimEnd());
    const actual = lines(userSolution);
    const expected = lines(expectedSolution);
    const mismatch = Array.from({ length: Math.max(expected.length, actual.length) }, (_, i) => i).find(
        (i) => expected[i] !== actual[i]
    );
    return mismatch === undefined
        ? { correct: true, message: 'Reference restored.' }
        : {
              correct: false,
              message: 'Compare line ' + (mismatch + 1) + ' with the source. Spacing and case count.',
          };
}
