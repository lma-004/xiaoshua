import glob, re
pat = re.compile(r'(?:\b[A-Za-z](?: [A-Za-z]){3,})')
for f in sorted(glob.glob('raw/*.md')):
    s = open(f, encoding='utf-8').read()
    hits = pat.findall(s)
    if hits:
        print(f, len(hits))
        for h in set(hits):
            print('   ', h)
