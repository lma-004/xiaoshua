import glob, re, os
for f in sorted(glob.glob('raw/*.md')):
    s = open(f, encoding='utf-8').read()
    for m in re.finditer(r'\\begin\{array\}\{[^}]*\}(.*?)\\end\{array\}', s, re.S):
        print('---', os.path.basename(f), '---')
        print(m.group(1)[:400].replace('\n', '\\n'))
