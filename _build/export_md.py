# -*- coding: utf-8 -*-
"""把题库 JSON 导出成 Markdown 文档（按年份 + 合集 + 配图目录）"""
import os, re, json, glob, shutil

BANK = os.path.join(os.environ['APPDATA'], '408-Quiz', 'bank')
OUT = r'C:\Users\28911\Documents\408刷题\真题文档'
IMG_SRC = os.path.join(BANK, 'images')

SUBS = ['数据结构', '计算机组成原理', '操作系统', '计算机网络']


def rel_url(url):
    """file:///C:/.../bank/images/2009/41_1.jpg -> images/2009/41_1.jpg"""
    u = url.replace('\\', '/')
    i = u.find('/bank/')
    if i >= 0:
        return u[i + len('/bank/'):]
    if u.startswith('images/'):
        return u
    return u.rsplit('/', 2)[-2] + '/' + u.rsplit('/', 1)[-1]


def md_text(text):
    """[[img:file:///...]] -> ![](images/...)"""
    if not text:
        return ''
    return re.sub(r'\[\[img:([^\]]+)\]\]', lambda m: '![](' + rel_url(m.group(1)) + ')', text)


def question_md(q, num, paper_year):
    typ = '单项选择题' if q['type'] == 'single' else '综合应用题'
    head = f"### 第 {num} 题 · {q['subject']} · {q['chapter']}（{q['score']} 分）"
    parts = [head, '']
    parts.append(md_text(q['stem']).strip())
    parts.append('')
    for img in q.get('images') or []:
        parts.append('![](' + rel_url(img) + ')')
        parts.append('')
    if q['type'] == 'single':
        for i, o in enumerate(q['options']):
            parts.append(f"**{chr(65 + i)}.** {md_text(o).strip()}")
            parts.append('')
        parts.append(f"**答案：{q.get('answer', '')}**")
        parts.append('')
        exp = md_text(q.get('explanation') or '').strip()
        if exp and not exp.startswith('考点：'):
            parts.append('**解析**')
            parts.append('')
            parts.append(exp)
        elif exp:
            parts.append(f"*{exp}（本题源站未提供官方逐题解析）*")
        parts.append('')
    else:
        parts.append('**参考答案**')
        parts.append('')
        parts.append(md_text(q.get('answerText') or '').strip() or '*源站未提供参考答案*')
        parts.append('')
    parts.append('---')
    parts.append('')
    return '\n'.join(parts)


def year_md(d):
    year = d['year']
    qs = d['questions']
    single = [q for q in qs if q['type'] == 'single']
    essay = [q for q in qs if q['type'] == 'essay']
    total = sum(q['score'] for q in qs)
    with_exp = sum(1 for q in single if not (q.get('explanation') or '').startswith('考点：'))

    lines = [f"# {year} 年全国硕士研究生招生考试 408 真题", '']
    lines.append(f"> 共 {len(qs)} 题：单项选择题 {len(single)} 题、综合应用题 {len(essay)} 题；合计 {total} 分。"
                 f"其中 {with_exp} 道单选题带官方解析。")
    lines.append('')
    lines.append('## 一、单项选择题')
    lines.append('')
    for i, q in enumerate(single, 1):
        lines.append(question_md(q, i, year))
    lines.append('## 二、综合应用题')
    lines.append('')
    for i, q in enumerate(essay, 41):
        lines.append(question_md(q, i, year))
    return '\n'.join(lines).rstrip() + '\n'


def main():
    os.makedirs(OUT, exist_ok=True)
    if os.path.isdir(os.path.join(OUT, 'images')):
        shutil.rmtree(os.path.join(OUT, 'images'))
    shutil.copytree(IMG_SRC, os.path.join(OUT, 'images'))

    files = sorted(glob.glob(os.path.join(BANK, '真题*.json')))
    docs, index_rows, n_q = [], [], 0
    for f in files:
        d = json.load(open(f, encoding='utf-8'))
        y = d['year']
        md = year_md(d)
        name = f'408真题{y}.md'
        with open(os.path.join(OUT, name), 'w', encoding='utf-8') as fh:
            fh.write(md)
        docs.append(md)
        single = sum(1 for q in d['questions'] if q['type'] == 'single')
        essay = len(d['questions']) - single
        total = sum(q['score'] for q in d['questions'])
        index_rows.append(f"| [{y}]({name}) | {len(d['questions'])} | {single} / {essay} | {total} |")
        n_q += len(d['questions'])
        print('写出', name, len(d['questions']), '题')

    readme = ['# 408 历年真题文档（2009–2021）', '',
              f'共 13 套、{n_q} 题，题目与答案/解析全部为 Markdown，配图在 `images/` 目录下（相对路径引用）。', '',
              '## 目录', '',
              '| 年份 | 题数 | 单选 / 综合 | 卷面分 |', '| --- | --- | --- | --- |']
    readme += index_rows
    readme += ['', '## 说明', '',
               '- 每份文档结构：单项选择题（题干、四个选项、答案、解析）→ 综合应用题（题干、参考答案）。',
               '- 标注「本题源站未提供官方逐题解析」的题目，只有官方答案字母；其余为官方解析原文。',
               '- 2011、2012 两套源文件缺第 45 题，2020 年第 30 题源文件残缺已剔除，故这三年为 46 题。',
               '- 单选题号 1–40、综合题号 41–47 与原始试卷一致。',
               '- 全部文档也可在「408 刷题」桌面程序里直接刷，程序内支持同样的 Markdown 渲染。', '']
    with open(os.path.join(OUT, 'README.md'), 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(readme))

    allmd = ['# 408 历年真题合集（2009–2021）', '',
             f'共 13 套、{n_q} 题。', '']
    for md in docs:
        allmd.append(md)
        allmd.append('')
    with open(os.path.join(OUT, '408真题合集2009-2021.md'), 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(allmd))
    print('合集与 README 已写出，总题数', n_q)
    print('输出目录', OUT)


if __name__ == '__main__':
    main()
