# -*- coding: utf-8 -*-
import re, sys
from parse import load, cut_sections, split_numbered
from build import split_options

def show_q(year, num, n=700):
    s, e, a = cut_sections(load(year))
    for k, t in split_numbered(s, 40):
        if k == num:
            print(f'===== {year} Q{num} 原文 =====')
            print(t[:n])
            h, o, tail = split_options(t)
            print('--- HEAD:', h[:200])
            print('--- OPTS:', o)
            print('--- TAIL:', tail[:200])
            return
    print('not found')

def show_essay_nums(year):
    s, e, a = cut_sections(load(year))
    items = split_numbered(e, 47)
    print(f'===== {year} 综合题切出编号 {[n for n,_ in items]} =====')
    # 找所有可能的题号行
    for m in re.finditer(r'^\s*(\d{2})\s*[.、．]', e, re.M):
        pass
    nums = re.findall(r'(?m)^\s*(\d{2})\s*[.、．]', e)
    print('行首两位数字:', nums)
    print(e[:1200])

def show_ans(year, n=1200):
    s, e, a = cut_sections(load(year))
    print(f'===== {year} 答案段前 {n} =====')
    print(a[:n])

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'q':
        show_q(int(sys.argv[2]), int(sys.argv[3]))
    elif cmd == 'e':
        show_essay_nums(int(sys.argv[2]))
    else:
        show_ans(int(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 1200)
