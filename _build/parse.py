# -*- coding: utf-8 -*-
"""408 真题 Markdown -> 题库 JSON 解析器（含结构体检模式）"""
import os, re, sys, json, html

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'raw')

SUBJECTS = [
    ('数据结构', 1, 11, [1, 1]),      # 单选 1-11，综合 2 题
    ('计算机组成原理', 12, 22, [1, 1]),
    ('操作系统', 23, 32, [1, 1]),
    ('计算机网络', 33, 40, [1, 0]),
]

def load(year):
    with open(os.path.join(RAW, f'{year}.md'), encoding='utf-8') as f:
        return f.read().replace('\r\n', '\n').replace('\r', '\n')


def cut_sections(text):
    """切出：单选、综合、答案 三段"""
    # 答案段起点
    m = re.search(r'\n\s*#*\s*[^\n]*参考答案', text)
    ans_start = m.start() if m else -1
    body = text[:ans_start] if ans_start > 0 else text
    answers = text[ans_start:] if ans_start > 0 else ''

    m1 = re.search(r'#+\s*一[、.]\s*单项选择题', body) or re.search(r'一[、.]\s*单项选择题', body)
    m2 = re.search(r'#+\s*二[、.]\s*综合应用题', body) or re.search(r'二[、.]\s*综合应用题', body)
    single = body[m1.end():m2.start()] if (m1 and m2) else ''
    essay = body[m2.end():] if m2 else ''
    return single, essay, answers


def split_numbered(block, maxn=40):
    """按行首的 “1.” “2.” 切分题目；返回 [(num, text)]"""
    lines = block.split('\n')
    items, cur, curnum = [], [], None
    for ln in lines:
        s = ln.strip()
        m = re.match(r'^(\d{1,2})\s*[.、．]\s*(.*)$', s)
        if m and 1 <= int(m.group(1)) <= maxn and (curnum is None or int(m.group(1)) == curnum + 1):
            if curnum is not None:
                items.append((curnum, '\n'.join(cur).strip()))
            curnum = int(m.group(1)); cur = [m.group(2)]
        else:
            if curnum is not None:
                cur.append(ln)
    if curnum is not None:
        items.append((curnum, '\n'.join(cur).strip()))
    return items


def split_options(text):
    """分离题干与 A/B/C/D 选项，兼容同行/分行/全角"""
    lines = text.split('\n')
    # 找第一个以 A. 开头的行，或题干内出现 “A. ... B. ...”
    first = None
    for i, ln in enumerate(lines):
        if re.match(r'^\s*[AＡ]\s*[.、．]', ln):
            first = i; break
    head, tail = None, None
    if first is not None:
        head = '\n'.join(lines[:first])
        tail = '\n'.join(lines[first:])
    else:
        # 同行形式：A. xx B. xx C. xx D. xx
        m = re.search(r'[AＡ]\s*[.、．].*[BＢ]\s*[.、．].*[CＣ]\s*[.、．].*[DＤ]\s*[.、．]', text, re.S)
        if m:
            head = text[:m.start()]
            tail = text[m.start():]
    if head is None:
        return text.strip(), []

    tail = re.sub(r'\s+', ' ', tail.replace('\n', ' ')).strip()
    marks = list(re.finditer(r'([A-D])\s*[.、．]\s*', tail))
    if not marks:
        return text.strip(), []
    opts = []
    for idx, mk in enumerate(marks):
        end = marks[idx + 1].start() if idx + 1 < len(marks) else len(tail)
        val = tail[mk.end():end].strip(' ;；,，')
        opts.append((mk.group(1), val))
    # 去掉题干尾部残留的 A.
    head = re.sub(r'\s*[A-D]\s*[.、．]\s*$', '', head.strip())
    return head.strip(), opts


def parse_answers(answers_text):
    """解析选择题答案 + 综合题答案要点"""
    single = {}
    # 单选答案区：从 “一、单项选择题” 到 “二、综合应用题” 或 “41.”
    m1 = re.search(r'一[、.]\s*单项选择题', answers_text)
    m2 = re.search(r'(二[、.]\s*综合应用题|41\s*[.、．])', answers_text)
    seg = answers_text[m1.end(): m2.start()] if (m1 and m2) else (answers_text[m1.end():] if m1 else answers_text)
    seg = re.sub(r'<[^>]+>', ' ', seg)
    for m in re.finditer(r'(\d{1,2})\s*[.、．]\s*([A-D]{1,4})\b', seg):
        n = int(m.group(1))
        if 1 <= n <= 40 and n not in single:
            single[n] = m.group(2)

    essays = {}
    # 综合答案：41.~47.
    chunks = re.split(r'\n\s*#*\s*(\d{2})\s*[.、．]\s*【?\s*答案', answers_text)
    # re.split 保留分隔符；处理后段
    if len(chunks) > 1:
        for i in range(1, len(chunks) - 1, 2):
            num = int(chunks[i]); body = chunks[i + 1]
            body = re.sub(r'^[^】\n]*】', '', body)
            essays[num] = body.strip()
    return single, essays


def inspect(year):
    text = load(year)
    single, essay, answers = cut_sections(text)
    s_items = split_numbered(single, 40)
    e_items = split_numbered(essay, 47)
    e_items = [(n, t) for n, t in e_items if n >= 41]
    sa, ea = parse_answers(answers)
    bad_opts = []
    img = len(re.findall(r'!\[\]\(', text))
    for n, t in s_items:
        h, o = split_options(t)
        if len(o) != 4:
            bad_opts.append((n, len(o)))
    return dict(year=year, single=len(s_items), nums=[n for n, _ in s_items],
                essay=len(e_items), essay_nums=[n for n, _ in e_items],
                ans=len(sa), ans_missing=[i for i in range(1, 41) if i not in sa],
                essay_ans=len(ea), img=img, bad_opts=bad_opts)


if __name__ == '__main__':
    years = range(2009, 2022)
    for y in years:
        try:
            info = inspect(y)
            print(f"{y}: 单选{info['single']:>2} 综合{info['essay']} 答案{info['ans']:>2} 综合答案{info['essay_ans']} 图{info['img']:>2} 缺答案{info['ans_missing']} 选项异常{info['bad_opts']}")
            if info['single'] != 40 or info['nums'] != list(range(1, 41)):
                print('   nums=', info['nums'])
            if info['essay_nums'] != list(range(41, 48)):
                print('   essay_nums=', info['essay_nums'])
        except Exception as e:
            print(y, 'ERR', type(e).__name__, e)
