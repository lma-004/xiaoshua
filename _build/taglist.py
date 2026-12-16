import glob, re, collections
c = collections.Counter()
for f in glob.glob('raw/*.md'):
    s = open(f, encoding='utf-8').read()
    for m in re.findall(r'</?([a-zA-Z][a-zA-Z0-9]*)', s):
        c[m.lower()] += 1
print(c.most_common())
