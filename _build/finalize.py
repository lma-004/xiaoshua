# -*- coding: utf-8 -*-
"""把 out/*.json 落到程序题库目录：下载配图 + 相对路径转 file:// 绝对路径"""
import os, json, glob, re, sys, urllib.request, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
BANK = os.path.join(os.environ['APPDATA'], '408-Quiz', 'bank')
BASE_URL = 'file:///' + BANK.replace('\\', '/') + '/'

def download(url, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if os.path.exists(dst) and os.path.getsize(dst) > 800:
        return 'skip'
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read()
    with open(dst, 'wb') as f:
        f.write(data)
    return 'ok'

def main():
    imgs = json.load(open(os.path.join(HERE, 'images.json'), encoding='utf-8'))
    stat = {'ok': 0, 'skip': 0, 'fail': 0}
    for it in imgs:
        dst = os.path.join(BANK, it['rel'].replace('/', os.sep))
        try:
            st = download(it['url'], dst)
            stat[st] += 1
        except Exception as e:
            stat['fail'] += 1
            print('  下载失败', it['rel'], e)
    print('图片:', stat)

    total = 0
    for f in sorted(glob.glob(os.path.join(OUT, '*.json'))):
        d = json.load(open(f, encoding='utf-8'))
        y = d['year']
        for q in d['questions']:
            q['images'] = [BASE_URL + r if not r.startswith('http') else r for r in q.get('images', [])]
            q['stem'] = re.sub(r'\[\[img:([^\]]+)\]\]', lambda m: '[[img:' + BASE_URL + m.group(1) + ']]', q['stem'])
            if q.get('options'):
                q['options'] = [re.sub(r'\[\[img:([^\]]+)\]\]', lambda m: '[[img:' + BASE_URL + m.group(1) + ']]', o) for o in q['options']]
            for key in ('explanation', 'answerText'):
                if q.get(key):
                    q[key] = re.sub(r'\[\[img:([^\]]+)\]\]', lambda m: '[[img:' + BASE_URL + m.group(1) + ']]', q[key])
        dst = os.path.join(BANK, f'真题{y}.json')
        with open(dst, 'w', encoding='utf-8') as fh:
            json.dump({'source': d['source'], 'year': y, 'questions': d['questions']}, fh, ensure_ascii=False, indent=1)
        total += len(d['questions'])
        print(f'写入 真题{y}.json  {len(d["questions"])} 题')
    print('合计写入', total, '题 ->', BANK)

if __name__ == '__main__':
    main()
