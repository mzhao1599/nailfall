// Threshold words found by offline search (kill-test, Dec 14 2026: code/comm2.mjs, a search over [P Q^-1, R T^-1]
// with P, Q, R, T orderings of the fingers). Key "s:k": a word over fingers 1..s that falls exactly when at least
// k of the s fingers are removed. Letter +i = clockwise loop on finger i, -i = counterclockwise.
// The easy families (k = 1, k = s - 1, k = s) are built in core.js. test/core.mjs re-verifies every entry.
export const SEARCHED = {
  '4:2': [1, 2, 3, -1, 4, -3, -2, -4, 3, 2, 1, -3, -2, -1, 4, 2, 3, -4, -2, -3],
  '5:3': [1, 2, 3, 4, -1, -2, -3, -4, 2, 5, 1, 4, 3, -5, -4, -3, -2, -1, 4, 3, 2, 1, 5, -3, -4, -1, -5, -2],
};
