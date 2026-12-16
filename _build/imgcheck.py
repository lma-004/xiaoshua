import json, glob, re, os
BANK = r"C:\Users\28911\AppData\Roaming\408-Quiz\bank"
miss = []
tot = 0
for f in sorted(glob.glob(os.path.join(BANK, "真题*.json"))):
    d = json.load(open(f, encoding="utf-8"))
    for q in d["questions"]:
        for name, t in [("stem", q.get("stem","")), ("exp", q.get("explanation","")), ("ans", q.get("answerText",""))]:
            for m in re.finditer(r'\[\[img:([^\]]+)\]\]', t or ""):
                tot += 1
                rel = m.group(1).replace("file:///" + BANK.replace("\\", "/") + "/", "")
                p = os.path.join(BANK, rel.replace("/", os.sep))
                if not os.path.exists(p) or os.path.getsize(p) < 800:
                    miss.append((q["id"], name, rel))
print("图片标记总数", tot, "缺失", len(miss))
for x in miss[:10]:
    print(x)
