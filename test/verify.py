"""Independent checker (shares no code with the JS app): for every word the JS side wrote, delete the letters of each
removed set, free-reduce, and compare "falls" with the rule evaluated here from its AST, on all 2^n subsets. Also
compares with the JS side's own falls bits when given.
usage: python3 test/verify.py kill-out.json [fuzz-out.json ...]   (exit 1 on any wrong subset)"""
import json, sys


def reduce(word):
    st = []
    for x in word:
        if st and st[-1] == -x:
            st.pop()
        else:
            st.append(x)
    return st


def falls(word, mask):
    return not reduce([x for x in word if not (mask >> (abs(x) - 1)) & 1])


def ev(a, m):
    if 'c' in a:
        return a['c']
    if 'v' in a:
        return bool((m >> a['v']) & 1)
    if 'and' in a:
        return all(ev(c, m) for c in a['and'])
    if 'or' in a:
        return any(ev(c, m) for c in a['or'])
    return sum(ev(c, m) for c in a['of']) >= a['k']


def check(items):
    wrong = subsets = disagree = 0
    for it in items:
        n, w = it['n'], it['word']
        for m in range(1 << n):
            subsets += 1
            f = falls(w, m)
            if f != ev(it['ast'], m):
                wrong += 1
                print('WRONG', it.get('label'), m)
            if 'falls' in it and bool(it['falls'][m]) != f:
                disagree += 1
                print('JS/PY DISAGREE', it.get('label'), m)
    return wrong, subsets, disagree


total = {'items': 0, 'subsets': 0, 'wrong': 0, 'disagree': 0}
for path in sys.argv[1:]:
    d = json.load(open(path))
    items = list(d.get('rules', [])) + list(d.get('items', []))
    for t in d.get('thresholds', []):
        items.append({'label': 'table ' + t['key'], 'n': t['s'], 'word': t['word'],
                      'ast': {'k': t['k'], 'of': [{'v': i} for i in range(t['s'])]}})
    w, s, dis = check(items)
    print(f'{path}: {len(items)} words, {s} subsets, {w} wrong, {dis} JS/Python disagreements')
    total['items'] += len(items); total['subsets'] += s; total['wrong'] += w; total['disagree'] += dis
print(json.dumps(total))
print('ALL PASS' if total['wrong'] == 0 and total['disagree'] == 0 else 'FAILED')
sys.exit(0 if total['wrong'] == 0 and total['disagree'] == 0 else 1)
