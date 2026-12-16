import json, glob, re
n_img = 0; n_head = 0; heads = []
for f in glob.glob(r"C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题*.json"):
    d = json.load(open(f, encoding="utf-8"))
    for q in d["questions"]:
        texts = [("stem", q.get("stem","")), ("exp", q.get("explanation","")), ("ans", q.get("answerText",""))]
        for name, t in texts:
            for m in re.finditer(r'!\[[^\]]*\]\(([^)]+)\)', t or ""):
                n_img += 1
                print("IMG", q["id"], name, m.group(1)[:80])
            for m in re.finditer(r'^\s*#{1,6}\s*(.*)$', t or "", re.M):
                n_head += 1
                if len(heads) < 12: heads.append((q["id"], name, m.group(0)[:40]))
print("raw md images:", n_img, "headings:", n_head)
for h in heads: print(h)
