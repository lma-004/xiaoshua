import json, glob, re, collections, os
BANK = r'C:\Users\28911\AppData\Roaming\408-Quiz\bank'

pats = {
    'letter-gaps': r'\b[a-zA-Z] [a-zA-Z] [a-zA-Z]\b',
    'double-semi': r';\s*;',
    'semi-space': r'\w\s;\s',
    'long-line': None,
    'pipe-line': r'^\s*\|',
    'brace': r'[{}]',
    'underscore-dup': r'_{4,}',
    'arrow-space': r'-\s*>',
    'hash': r'#\s*\d',
    'html': r'<[a-zA-Z/]',
    'latex': r'\\[a-zA-Z]',
    'quote-mark': r'【\s*】',
    'blank-colon': r'^\s*[:：]\s*$',
}
hits = collections.Counter()
samples = collections.defaultdict(list)

for f in sorted(glob.glob(os.path.join(BANK, '真题*.json'))):
    d = json.load(open(f, encoding='utf-8'))
    for q in d['questions']:
        fields = [('stem', q.get('stem') or ''), ('exp', q.get('explanation') or ''), ('ans', q.get('answerText') or '')]
        for i, o in enumerate(q.get('options') or []):
            fields.append((f'opt{chr(65+i)}', o))
        for name, t in fields:
            for k, p in pats.items():
                if p is None:
                    if k == 'long-line':
                        for ln in t.split('\n'):
                            if len(ln) > 220:
                                hits[k] += 1
                                if len(samples[k]) < 6: samples[k].append((q['id'], name, len(ln), ln[:120]))
                    continue
                if re.search(p, t, re.M):
                    hits[k] += 1
                    if len(samples[k]) < 6: samples[k].append((q['id'], name, re.search(p, t, re.M).group(0)))
for k, v in hits.most_common():
    print(k, v, samples[k][:4])
