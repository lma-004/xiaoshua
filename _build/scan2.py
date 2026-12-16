import json, glob, re, collections
c = collections.Counter(); samples = {}
for f in glob.glob(r"C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题*.json"):
    d = json.load(open(f, encoding="utf-8"))
    for q in d["questions"]:
        texts = [q.get("stem",""), q.get("explanation",""), q.get("answerText","")] + q.get("options", [])
        for t in texts:
            for pat, name in [(r'-\s*>', 'dash-arrow'), (r'\$', 'dollar'), (r'\\[a-zA-Z]{2,}', 'latex-cmd'),
                              (r'\\[{}]', 'brace'), (r'&\w+;', 'entity'), (r'\[\[img', 'imgmarker-ok'),
                              (r'\*\*', 'md-bold'), (r'^\s*#{1,6}\s', 'md-head'), (r'\s{3,}', 'spaces3')]:
                if re.search(pat, t or '', re.M):
                    c[name] += 1
                    samples.setdefault(name, (q["id"], (t or "")[:120]))
for k, v in c.most_common():
    print(k, v, samples[k])
