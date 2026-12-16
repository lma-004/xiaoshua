import json,glob,re,collections
c=collections.Counter()
samples={}
for f in glob.glob(r"C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题*.json"):
    d=json.load(open(f,encoding="utf-8"))
    qs=d["questions"] if isinstance(d,dict) else d
    for q in qs:
        texts=[q.get("stem",""),q.get("explanation",""),q.get("answerText","")]+q.get("options",[])
        for t in texts:
            for m in re.findall(r"</?[a-zA-Z][^>]{0,40}>",t or ""):
                tag=m.split()[0].rstrip(">").lstrip("</")
                c[tag]+=1
                samples.setdefault(tag,(f.split("\\")[-1],q["id"],t[:160]))
for k,v in c.most_common():
    print(k,v,samples[k])
