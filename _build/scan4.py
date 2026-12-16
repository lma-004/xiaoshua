import json, glob, os, re, collections
bad = []
for f in sorted(glob.glob(r"C:\Users\28911\AppData\Roaming\408-Quiz\bank\*.json")):
    raw = open(f, 'rb').read()
    try:
        json.loads(raw.decode('utf-8'))
    except Exception as e:
        bad.append((os.path.basename(f), raw[:6], str(e)[:60]))
print("bad files:", bad)

c = collections.Counter(); samples = {}
for f in sorted(glob.glob(r"C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题*.json")):
    d = json.load(open(f, encoding="utf-8"))
    for q in d["questions"]:
        for name, t in [("stem", q.get("stem","")), ("exp", q.get("explanation","")), ("ans", q.get("answerText",""))] + [("opt", o) for o in q.get("options", [])]:
            for mm in re.finditer(r"</?[a-zA-Z][^>]{0,30}>", t or ""):
                tag = mm.group(0)
                c[tag[:20]] += 1
                samples.setdefault(tag[:20], (q["id"], name, (t or "")[:100]))
print("left tags:", c.most_common(10))
for k, v in list(samples.items())[:6]:
    print(k, v)
