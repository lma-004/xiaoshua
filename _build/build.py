# -*- coding: utf-8 -*-
"""408 真题 Markdown -> 题库 JSON（v2：行级选项解析、选项配图、答案段多种格式）"""
import os, re, json, html
from parse import load, cut_sections, split_numbered

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')

SUBJ_BY_NUM = {}
for i in range(1, 12):  SUBJ_BY_NUM[i] = '数据结构'
for i in range(12, 23): SUBJ_BY_NUM[i] = '计算机组成原理'
for i in range(23, 33): SUBJ_BY_NUM[i] = '操作系统'
for i in range(33, 41): SUBJ_BY_NUM[i] = '计算机网络'
ESSAY_SUBJ = {41: '数据结构', 42: '数据结构', 43: '计算机组成原理', 44: '计算机组成原理',
              45: '操作系统', 46: '操作系统', 47: '计算机网络'}

CH = {
 '数据结构': [
   (['排序', '堆排序', '快排', '快速排序', '归并', '基数排序', '希尔', '冒泡', '插入排序', '选择排序', '稳定'], '排序'),
   (['查找', '折半', '散列', '哈希', 'B树', 'B+树', '二叉排序', '平衡二叉树', '红黑树', '平均查找长度', 'ASL', 'KMP'], '查找'),
   (['图', '邻接', '拓扑', '最短路径', 'Dijkstra', 'Floyd', 'Prim', 'Kruskal', '关键路径', 'AOE', 'AOV', '生成树', '顶点'], '图'),
   (['树', '二叉树', '结点', '叶子', '叶结点', '哈夫曼', 'WPL', '先序', '中序', '后序', '层序', '森林', '孩子兄弟'], '树与二叉树'),
   (['串', '模式匹配'], '串'),
   (['栈', '队列', '循环队列', '出栈', '入栈', '递归'], '栈和队列'),
   (['线性表', '顺序表', '链表', '单链表', '双链表', '循环链表', '顺序存储'], '线性表'),
 ],
 '计算机组成原理': [
   (['总线', '突发传送', '总线带宽'], '总线'),
   (['中断', 'DMA', 'I/O', 'IO 接口', '磁盘', '打印机', '程序查询', '通道'], '输入输出系统'),
   (['指令', '寻址', '汇编', 'CPI', '流水线', '数据通路', '控制器', '寄存器', '微指令', '异常', '内核态', '用户态'], '中央处理器'),
   (['Cache', 'cache', '主存', '存储', '页表', 'TLB', '虚拟存储', '映射', '芯片', '存储器'], '存储系统'),
   (['补码', 'IEEE', '浮点', '溢出', '原码', '反码', '移码', '字长', '校验', '海明', 'CRC', '进制', '机器数'], '数据的表示和运算'),
   (['计算机系统', '性能', '运算速度', 'MIPS', 'FLOPS', '冯·诺依曼'], '计算机系统概述'),
 ],
 '操作系统': [
   (['文件', '目录', '索引结点', 'inode', '磁盘空间', 'FAT', '文件系统'], '文件管理'),
   (['I/O', '设备', '缓冲', 'SPOOLing', '磁盘调度', '驱动'], '输入输出管理'),
   (['页', '分页', '分段', '虚存', '虚拟内存', '缺页', '置换', '地址变换', '内存管理', '段页', '局部性'], '内存管理'),
   (['进程', '线程', '调度', '死锁', '信号量', '互斥', '同步', 'PV', '临界区', '银行家'], '进程与线程'),
   (['操作系统', '内核', '系统调用', '特权'], '操作系统概述'),
 ],
 '计算机网络': [
   (['HTTP', 'DNS', 'FTP', 'SMTP', '邮件', '域名', 'Web', 'URL'], '应用层'),
   (['TCP', 'UDP', '拥塞', '流量控制', '滑动窗口', '端口', '握手', '挥手', '重传'], '传输层'),
   (['IP', '路由', '子网', 'CIDR', 'ARP', 'ICMP', 'NAT', '分片', '转发', '距离向量', 'OSPF', 'BGP'], '网络层'),
   (['以太网', 'CSMA', '帧', 'MAC', '交换机', 'CRC', '冲突', 'VLAN'], '数据链路层'),
   (['编码', '曼彻斯特', '调制', '信道', '波特', '奈奎斯特', '香农', '双绞线', '光纤'], '物理层'),
   (['体系结构', 'OSI', '分层', '协议', '参考模型'], '计算机网络体系结构'),
 ],
}

def classify(subject, text):
    rules = CH.get(subject, [])
    score = {}
    for kws, chap in rules:
        n = sum(text.count(kw) * len(kw) for kw in kws)   # 关键词越长越具体，权重越高
        if n:
            score[chap] = score.get(chap, 0) + n
    if not score:
        return rules[-1][1] if rules else '综合'
    order = {chap: i for i, (_, chap) in enumerate(rules)}
    return max(score.items(), key=lambda kv: (kv[1], -order.get(kv[0], 99)))[0]

IMG_RE = re.compile(r'!\[[^\]]*\]\(([^)]+)\)')
TABLE_RE = re.compile(r'<table>.*?</table>', re.S | re.I)
MARKER = re.compile(r'\[\[img:([^\]]+)\]\]')
TAGS = r'table|tr|td|th|br|img|sup|sub|p|span|font'
TAG_RE = re.compile(r'</?(?:' + TAGS + r')\b[^>]*>', re.I)
NON_TAG_LT = re.compile(r'<(?!/?(?:' + TAGS + r')\b)', re.I)

LATEX_MAP = [
    (r'\\times', '×'), (r'\\cdot', '·'), (r'\\div', '÷'), (r'\\pm', '±'),
    (r'\\leqslant', '≤'), (r'\\geqslant', '≥'), (r'\\leq', '≤'), (r'\\geq', '≥'),
    (r'\\neq', '≠'), (r'\\approx', '≈'), (r'\\infty', '∞'),
    (r'\\rightarrow', '→'), (r'\\to\b', '→'), (r'\\Rightarrow', '⇒'), (r'\\Leftarrow', '⇐'),
    (r'\\leftarrow', '←'), (r'\\cup', '∪'), (r'\\cap', '∩'),
    (r'\\in\b', '∈'), (r'\\notin', '∉'), (r'\\subseteq', '⊆'), (r'\\emptyset', '∅'),
    (r'\\sum', 'Σ'), (r'\\prod', 'Π'), (r'\\int', '∫'),
    (r'\\lfloor', '⌊'), (r'\\rfloor', '⌋'), (r'\\lceil', '⌈'), (r'\\rceil', '⌉'),
    (r'\\dots', '…'), (r'\\ldots', '…'), (r'\\cdots', '…'),
    (r'\\quad', ' '), (r'\\qquad', ' '), (r'\\,', ' '), (r'\\;', ' '), (r'\\!', ''),
    (r'\\ast', '*'), (r'\\star', '*'), (r'\\prime', "'"),
    (r'\\hline', ''), (r'\\&', '&'),
]

ARRAY_RE = re.compile(r'\\begin\{array\}\{[^}]*\}((?:(?!\\begin\{array\}).)*?)\\end\{array\}', re.S)
WRAP_RE = re.compile(r'\\(?:mathrm|text|textbf|texttt|operatorname|mathbf|mathbb|mathcal)\s*\{([^{}]*)\}')
CODE_HINT = re.compile(r'\b(?:for|while|if|else|int|unsigned|short|char|void|return|break|continue|count|degree|printf|scanf|put|get)\b|;|&&|\|\|')
CODE_LINE = re.compile(r'^[\w\s\[\]\(\)\{\}<>+\-*/%=,;&!|.^~:"]{2,120}$')


def strips_wrap(s):
    def fix(m):
        inner = m.group(1)
        if len(re.findall(r'(?<![\w])\w(?![\w])', inner)) >= 3:
            inner = re.sub(r'(?<=\S) (?=\S)', '', inner)
            inner = split_words(inner)
        return inner
    for _ in range(3):
        s = WRAP_RE.sub(fix, s)
    return s


KEYWORDS = ['unsigned', 'short', 'IsExistEL', 'numVertices', 'Available', 'Allocation',
            'MGraph', 'degree', 'count', 'return', 'while', 'float', 'double', 'struct',
            'else', 'void', 'char', 'long', 'for', 'int', 'if', 'Need', 'Max']
TYPE_WORDS = {'unsigned', 'short', 'int', 'char', 'long', 'float', 'double', 'void', 'struct', 'MGraph'}


def split_words(s):
    """把粘连的代码碎片按关键字切开：intdegree -> int degree、shortsi -> short si"""
    def seg(tok):
        best = None
        for k in sorted(KEYWORDS, key=len, reverse=True):
            rest = tok[len(k):]
            if tok.startswith(k) and (len(rest) >= 2 or (len(rest) == 1 and len(rest) == 1 and k in TYPE_WORDS)):
                if rest[0].islower() or rest[0].isupper():
                    best = k + ' ' + seg(rest)
                    break
        return best or tok

    out = []
    for tok in re.split(r'([A-Za-z]{4,})', s):
        out.append(seg(tok) if re.fullmatch(r'[A-Za-z]{4,}', tok or '') else tok)
    return re.sub(r' {2,}', ' ', ''.join(out)).strip()


def despace_code(s):
    """把被空格逐字拆开的代码还原：w h i l e -> while，> = -> >= ...
    只在真的出现“逐字母空格”时才动手，正常代码原样保留"""
    s = re.sub(r'[ \t]{2,}', '\x00', s)              # 双空格先标记为词边界
    letter_run = re.search(r'(?<![\w\x00])(?:[A-Za-z] ){3,}[A-Za-z](?![\w\x00])', s)
    if letter_run:
        if '\x00' in s:                              # 有词边界：只在词内合并
            s = re.sub(r'(?<=\S) (?=\S)', '', s)
        else:                                        # 全句单空格：合并后按关键字切词
            s = re.sub(r'(?<=\S) (?=\S)', '', s)
            s = split_words(s)
    s = re.sub(r'(?<=\d) (?=\d)', '', s)             # 6 5 5 3 0 -> 65530
    s = s.replace('\x00', ' ')
    s = re.sub(r'>\s*=', '>=', s)
    s = re.sub(r'<\s*=', '<=', s)
    s = re.sub(r'=\s*=', '==', s)
    s = re.sub(r'!\s*=', '!=', s)
    s = re.sub(r'\+\s*\+', '++', s)
    s = re.sub(r'-\s*-(?=[;)\s])', '--', s)
    s = re.sub(r'(?<![\u4e00-\u9fff])且(?![\u4e00-\u9fff])', ' && ', s)
    s = re.sub(r'(?<![\u4e00-\u9fff])或(?![\u4e00-\u9fff])', ' || ', s)
    s = re.sub(r'\s+([;,)\]])', r'\1', s)
    s = re.sub(r'([(\[])\s+', r'\1', s)
    s = re.sub(r'\s{2,}', ' ', s)
    return s.strip()


def latex_plain(t):
    """代码行里的残留 LaTeX：\\quad、\\mathrm 等去掉"""
    for a, b in LATEX_MAP:
        t = re.sub(a, b, t)
    t = re.sub(r'\\[a-zA-Z]+\s*', '', t)
    return t.replace('\\{', '{').replace('\\}', '}').replace('\\', '').replace('{', '').replace('}', '')


def convert_array(body, fence=True):
    """array 环境：代码 -> 代码块（或纯文本行）；纯数值矩阵 -> Markdown 表格"""
    if '```' in body:                      # 嵌套外层：只脱掉外壳
        body = body.replace('\\left', '').replace('\\right', '').replace('\\{', '').replace('\\}', '')
        return '\n' + strips_wrap(body).strip() + '\n'

    rows = [r.strip() for r in body.split('\\\\')]
    rows = [r.strip().lstrip('&').strip() for r in rows if r.strip() not in ('', '&')]
    if not rows:
        return '\n'
    rows = [strips_wrap(r) for r in rows]
    rows = [latex_plain(r) for r in rows]

    is_code = any(CODE_HINT.search(r) for r in rows)
    if is_code:
        lines = []
        for r in rows:
            r = r.replace('&', ' ').replace('$$', '')
            r = r.replace('{', '').replace('}', '')      # LaTeX 分组花括号是噪声
            r = despace_code(r)
            if r:
                lines.append(r)
        body_txt = '\n'.join(lines)
        return ('\n```\n' + body_txt + '\n```\n') if fence else ('\n' + body_txt + '\n')

    grid = []
    for r in rows:
        cells = [c.strip() for c in r.split('&')]
        grid.append(cells)
    width = max(len(g) for g in grid)
    grid = [g + [''] * (width - len(g)) for g in grid]
    out = ['|' + '|'.join([' '] * width) + '|', '|' + '|'.join([' --- '] * width) + '|']
    for g in grid:
        out.append('| ' + ' | '.join(g) + ' |')
    return '\n' + '\n'.join(out) + '\n'


def reflow_code(txt):
    """源码里几条语句被挤在一行的代码，按分号/花括号重新断行"""
    txt = re.sub(r'\b(else|do)(?=[A-Za-z_])', r'\1 ', txt)
    txt = re.sub(r'(?<=[\u4e00-\u9fff])(?=(?:typedef|struct|int|char|void|float|double|ElemType|LinkList|LNode|Node|else|if|for|while|return|printf)\b)', '\n', txt)
    txt = re.sub(r'(?<=[\u4e00-\u9fff；;])\s*(?=\})', '\n', txt)
    txt = re.sub(r';(?=\s*(?:else|typedef|struct|int|char|void|float|double|return|printf|if|for|while|LinkList|ElemType|LNode|Node)\b)', ';\n', txt)
    txt = re.sub(r'\}(?=\s*[A-Za-z_*])', '}\n', txt)
    return txt


def clean_fence(block):
    """清理源码自带的 ``` 代码块内部的 LaTeX 噪声（2009/2010 的 PV 操作等）"""
    had_array = '\\begin{array}' in block
    inner = re.sub(r'^```[a-zA-Z]*\s*', '', block.strip())
    inner = re.sub(r'```$', '', inner).strip('\n')
    inner = ARRAY_RE.sub(lambda m: convert_array(m.group(1), fence=False), inner)
    inner = re.sub(r'\$\$?', '', inner)
    for a, b in LATEX_MAP:
        inner = re.sub(a, b, inner)
    inner = strips_wrap(inner)
    inner = re.sub(r'\\[a-zA-Z]+\s*', '', inner)
    inner = inner.replace('\\', '')
    inner = inner.replace('^{*}', '*').replace('^{ }', '*')
    inner = re.sub(r'\{([*A-Za-z0-9]{1,3})\}', r'\1', inner)
    inner = reflow_code(inner)
    out = []
    for ln in inner.split('\n'):
        ln = despace_code(ln.strip())
        if had_array and re.fullmatch(r'[\{\}\s]*', ln):
            continue                                     # array 转出来的花括号空壳行
        out.append(ln)
    return '```\n' + '\n'.join(out) + '\n```'


def wrap_code(text):
    """连续多行代码段包成 ``` 代码块（题内孤立的两三行代码也能识别）"""
    if '```' in text:
        return text
    lines = text.split('\n')
    out, buf, blanks = [], [], 0

    def looks_code(t):
        if '。' in t or len(t) > 130:
            return False
        if re.match(r'^(?:Struct|struct)\b', t):
            return True
        if not re.search(r'[;=]', t):
            return False
        head = re.match(r'^\s*(?:for|while|if|else|int|unsigned|short|char|long|float|double|void|return|break|continue|switch|printf|scanf|Struct|struct|[A-Za-z_]\w*\s*[=\[\(])', t)
        return bool(head) and (bool(re.search(r'[;(){}]', t)) or t.count('=') >= 1)

    def is_continuation(t):
        """struct 成员行、}a; 这类收尾行"""
        return bool(re.match(r'^(?:[A-Za-z_]\w*[ \t]+\w+\s*;|\}\s*\w*\s*;|\};?)$', t))

    def flush():
        nonlocal buf
        if len(buf) == 1:
            out.append(despace_code(buf[0]))          # 单独一行只管空格，不包块
        elif buf:
            out.append('```')
            out.extend(despace_code(x) for x in buf)
            out.append('```')
        buf = []

    for ln in lines:
        t = ln.strip()
        if not t:
            if buf:
                continue                              # 代码段里的空行不算结束
            out.append('')
            continue
        if looks_code(t) or (buf and is_continuation(t)):
            buf.append(t)
        else:
            had_buf = bool(buf)
            flush()
            if had_buf:
                out.append('')
            out.append(ln)
    flush()
    return re.sub(r'\n{3,}', '\n\n', '\n'.join(out)).strip()


def clean_math(s):
    fences = []

    def stash(m):
        fences.append(clean_fence(m.group(0)))
        return f'\x02{len(fences)-1}\x02'

    s = re.sub(r'```[\s\S]*?```', stash, s)          # 已有代码块先保护起来，别被下面的花括号清洗破坏
    s = re.sub(r'\$\$?', '', s)
    s = s.replace('\\varnothing', '∅').replace('\\emptyset', '∅')
    s = ARRAY_RE.sub(lambda m: convert_array(m.group(1)), s)
    s = re.sub(r'```[\s\S]*?```', stash, s)          # array 新生成的代码块同样保护
    for a, b in LATEX_MAP:
        s = re.sub(a, b, s)
    for _ in range(3):
        s = strips_wrap(s)
        s = re.sub(r'\\[a-zA-Z]+\s*', '', s)
    s = re.sub(r'\^\s*\{([^{}]*)\}', r'^\1', s)
    s = re.sub(r'_\s*\{([^{}]*)\}', r'_\1', s)
    s = s.replace('\\{', '{').replace('\\}', '}').replace('\\', '')
    s = re.sub(r'\{\s*(-?\d[\d\s,.\-]*,[\d\s,.\-]*)\s*\}', '\x03\\1\x04', s)   # 数值集合 {…} 保留
    s = re.sub(r'(?m)^(\s*(?:Struct|struct)\b[^\n{]*)\{', '\\1\x05', s)        # 结构体花括号保留
    s = re.sub(r'(?m)^\}\s*(\w*)\s*;', '\x06\\1;', s)
    s = s.replace('{', '').replace('}', '').replace('\x03', '{').replace('\x04', '}').replace('\x05', '{').replace('\x06', '}')
    s = re.sub(r'\x02(\d+)\x02', lambda m: fences[int(m.group(1))], s)
    return s

def table_to_text(raw):
    """HTML 表格 -> Markdown 表格（首行为表头，插入分隔行，界面与文档都能渲染成真表格）"""
    rows = re.findall(r'<tr>(.*?)</tr>', raw, re.S | re.I)
    grid = []
    for r in rows:
        cells = re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, re.S | re.I)
        cells = [NON_TAG_LT.sub('&lt;', c) for c in cells]
        cells = [TAG_RE.sub(' ', c).strip() for c in cells]
        cells = [html.unescape(c) if '&lt;' in c or '&amp;' in c else c for c in cells]
        if any(cells):
            grid.append(cells)
    if not grid:
        return '\n'
    width = max(len(r) for r in grid)
    grid = [r + [''] * (width - len(r)) for r in grid]
    lines = ['| ' + ' | '.join(grid[0]) + ' |',
             '|' + '|'.join([' --- '] * width) + '|']
    for r in grid[1:]:
        lines.append('| ' + ' | '.join(r) + ' |')
    return '\n' + '\n'.join(lines) + '\n'

HEX_RUN = re.compile(r'(?<![\w])(?:[0-9A-F] ){3,}[0-9A-F](?![\w])')


def squash_hex(m):
    t = m.group(0).replace(' ', '')
    return t if any(c.isdigit() for c in t) else m.group(0)


def clean(text):
    if not text:
        return ''
    s = html.unescape(text)
    s = TABLE_RE.sub(lambda m: table_to_text(m.group(0)), s)
    s = re.sub(r'<br\s*/?>', '\n', s, flags=re.I)
    s = re.sub(r'<sup>\s*([^<]*?)\s*</sup>', r'^\1', s, flags=re.I)
    s = re.sub(r'<sub>\s*([^<]*?)\s*</sub>', r'_\1', s, flags=re.I)
    # 只吃真正的 HTML 标签，避免把 a<b、k<n 这类比较符当标签删掉
    s = NON_TAG_LT.sub('&lt;', s)
    s = TAG_RE.sub('', s)
    s = html.unescape(s)
    s = re.sub(r'^[ \t]*#{1,6}[ \t]*', '', s, flags=re.M)
    s = re.sub(r'-\s*>\s*', '->', s)
    s = clean_math(s)
    s = HEX_RUN.sub(squash_hex, s)      # B 0 5 2 H -> B052H
    s = re.sub(r'(?<=[0-9A-F]) ([HB])(?=[\s，。、；)）,])', r'\1', s)   # 052 H -> 052H
    s = re.sub(r'\[\s+', '[', s)
    s = re.sub(r'\s+\]', ']', s)
    s = re.sub(r'(?<=[0-9A-Za-z\)\]]) +;', ';', s)
    s = s.replace(';;', ';')
    s = re.sub(r'(?<=[0-9A-Za-z\)\]]) +,', ',', s)
    s = wrap_code(s)
    s = re.sub(r'```[ \t]*\n\s*\n\s*```', '', s)      # 源文件被拆成两截的代码块合并
    s = reflow_code(s)
    s = s.replace('\u3000', ' ')
    s = re.sub(r'[ \t]{2,}', ' ', s)
    s = re.sub(r'\n{3,}', '\n\n', s)
    s = '\n'.join(ln.rstrip() for ln in s.split('\n')).strip()
    return s

# ---------------- 选项解析 ----------------
OPT_LINE = re.compile(r'^\s*([A-DＡ-Ｄ])\s*(?:[.、．,，:：)）]|\s+|(?=\S))')
CUT_TAIL = re.compile(r'(【\s*解析\s*】)|(【\s*答\s*案\s*】)|(【\s*】)|(解答\s*[:：])|(答案\s*[:：])')

def relaxed_split(block, lo, hi):
    """按行首题号切分，允许跳号（源文件偶有缺号）"""
    items, cur, curnum = [], [], None
    for ln in block.split('\n'):
        s = ln.strip()
        m = re.match(r'^(\d{1,2})\s*[.、．]\s*(.*)$', s)
        if m:
            n = int(m.group(1))
            if lo <= n <= hi and (curnum is None or n > curnum):
                if curnum is not None:
                    items.append((curnum, '\n'.join(cur).strip()))
                curnum, cur = n, [m.group(2)]
                continue
        if curnum is not None:
            cur.append(ln)
    if curnum is not None:
        items.append((curnum, '\n'.join(cur).strip()))
    return items

def _opt_marks(raw):
    """只认“行首 + 顿号/点号”或“空白后 + 点号”的选项标号，避免把正文里的 A、B、C 当选项"""
    out = []
    for m in re.finditer(r'([A-Da-d])\s*([.．:：])', raw):
        p = m.start()
        if p == 0 or raw[p - 1] in ' \n\t\u3000':
            out.append(m)
    for m in re.finditer(r'(?m)^[ \t]*([A-Da-d])\s*[.、．:：]\s*', raw):
        if not any(abs(m.start() - o.start()) < 2 for o in out):
            out.append(m)
    return sorted(out, key=lambda m: m.start())

def split_options(text):
    raw = text
    tail = ''
    m = CUT_TAIL.search(raw)
    if m and m.start() > 0:
        tail, raw = raw[m.start():], raw[:m.start()]
    marks = _opt_marks(raw)
    want = 'ABCD'
    picks = []
    for mk in marks:
        if len(picks) == 4:
            break
        if mk.group(1) == want[len(picks)]:
            picks.append(mk)
    if len(picks) < 4:                      # 源文件标号有误时按位置取前四个
        picks = marks[:4]
    if len(picks) < 2:
        return clean(raw), [], tail
    head = raw[:picks[0].start()]
    opts = []
    for i, mk in enumerate(picks):
        end = picks[i + 1].start() if i + 1 < len(picks) else len(raw)
        opts.append((want[i], clean(raw[mk.end():end]).strip(' ;；,，、\n')))
    return clean(head), opts, tail

# ---------------- 答案段解析 ----------------
def norm_ans_seg(seg):
    seg = re.sub(r'<[^>]+>', ' ', seg)
    return seg.replace('|', ' ')

def parse_single_answers(ans_text):
    out = {}
    m1 = re.search(r'一[、.]\s*单项选择题', ans_text)
    m2 = re.search(r'(二[、.]\s*综合应用题|\n\s*#*\s*41\s*[.、．])', ans_text)
    seg = ans_text[m1.end(): m2.start()] if (m1 and m2) else (ans_text[m1.end():] if m1 else ans_text)
    seg = norm_ans_seg(seg)
    for m in re.finditer(r'(?<![\d.])(\d{1,2})\s*[.、．]\s*([A-D]{1,4})(?![A-Za-z])', seg):
        n = int(m.group(1))
        if 1 <= n <= 40 and n not in out:
            out[n] = m.group(2)
    return out

def parse_answer_blocks(ans_text):
    """2020/2013 风格：答案段按题重复给出 【答案】+【解析】；顺带收综合题解答"""
    d_ans, d_exp, d_essay = {}, {}, {}
    for num, blk in relaxed_split(ans_text, 1, 47):
        if 1 <= num <= 40:
            m = re.search(r'【\s*答\s*案\s*】\s*[：:]?\s*([A-D]{1,4})', blk)
            if m:
                d_ans[num] = m.group(1)
            em = re.search(r'【\s*解析\s*】', blk)
            if em:
                d_exp[num] = blk[em.end():].strip()
        else:
            d_essay[num] = blk
    return d_ans, d_exp, d_essay

def parse_essay_answers(ans_text):
    out = {}
    marks = list(re.finditer(r'\n\s*#*\s*(\d{2})\s*[.、．]\s*(?:【\s*)?(?:解答|解析|答案要点|参考答案|答\s*案)', ans_text))
    for i, mk in enumerate(marks):
        n = int(mk.group(1))
        if not (41 <= n <= 47):
            continue
        end = marks[i + 1].start() if i + 1 < len(marks) else len(ans_text)
        body = re.sub(r'^[^】\n]{0,6}】', '', ans_text[mk.end():end]).strip()
        if n not in out or len(body) > len(out[n]):
            out[n] = body
    return out

def parse_inline_answer(text):
    m = re.search(r'(【\s*答\s*案\s*】|【\s*】|解答\s*[:：]|答案\s*[:：])', text)
    if not m:
        return '', ''
    after = text[m.end():]
    am = re.search(r'[A-D]{1,4}', after[:12])
    letter = am.group(0) if am else ''
    rest = after[am.end():] if am else after
    rest = re.sub(r'^\s*[.、．]?\s*', '', rest)
    rest = re.sub(r'^【\s*解析\s*】', '', rest)
    return letter, rest

# ---------------- 组题 ----------------
# 源文件损坏、已人工校对/直接剔除的题目
OVERRIDES = {
    (2016, 14): {'options': ['22H', '33H', '44H', '77H']},
    (2020, 20): {'options': ['I, II', 'I, II, IV', 'II, III', 'II, III, IV']},
    (2020, 25): {'options': ['I, II', 'I, II, IV', 'III, IV', 'II, III, IV']},
    (2020, 26): {'options': ['I, II', 'III, IV', 'II, III, IV', 'I, II, III, IV']},
    (2017, 8): {'options': ['图 A', '图 B', '图 C', '图 D']},   # 源文件只有一个合成图，选项按图内 A–D 子图
    (2020, 38): {'options': ['4ms', '8ms', '24ms', '48ms']},
}
DROP = {(2020, 30)}   # 2020 第30题源文件缺选项C，无法还原，剔除
IMG_OPTIONS = {(2009, 4), (2010, 3)}   # 四个选项都是图片

# 源文件排版彻底损坏、需要人工重写的字段：(年, 题号, 字段) -> 成品 Markdown
def _polish_line(line):
    """代码行收尾打磨：全角标点转半角、* = -> *=、· 当分号、一= -> -=；// 注释原样保留"""
    m = re.match(r'^(.*?)(\s*//.*)$', line)
    code, cmt = (m.group(1), m.group(2)) if m else (line, '')
    code = code.replace('·', ';')
    code = re.sub(r'一\s*(?==)', '-', code)
    code = re.sub(r'一\s*>', '->', code)
    for a, b in [('（', '('), ('）', ')'), ('，', ','), ('；', ';'), ('：', ';'),
                 ('｛', '{'), ('｝', '}'), ('！', '!'), ('＝', '='), ('＋', '+'), ('＃', '#')]:
        code = code.replace(a, b)
    code = re.sub(r'(?<=[\w\)\]])\s*\*\s*=\s*(?!=)', '*=', code)
    code = re.sub(r'(?<=[\w\)\]])\s*\+\s*=\s*', '+=', code)
    code = re.sub(r'(?<=[\w\)\]])\s*-\s*=\s*', '-=', code)
    code = re.sub(r'(?<=[\w\)\]])\s*/\s*=\s*', '/=', code)
    return code.rstrip() + cmt


def repair_tables(text):
    """表格单元格被换行拆开时，把续行合并回一整行"""
    out, buf = [], None
    for ln in text.split('\n'):
        if buf is not None:
            buf += ' ' + ln.strip()
            if buf.rstrip().endswith('|'):
                out.append(buf)
                buf = None
            continue
        s = ln.strip()
        if s.startswith('|') and not s.endswith('|'):
            buf = s
        else:
            out.append(ln)
    if buf:
        out.append(buf)
    return '\n'.join(out)


def polish_code(text):
    """对所有 ``` 代码块逐行打磨"""
    def rep(m):
        head, body, tail = m.group(1), m.group(2), m.group(3)
        lines = [_polish_line(l) for l in body.rstrip('\n').split('\n')]
        return head + '\n'.join(lines) + '\n' + tail
    return re.sub(r'(```[^\n]*\n)(.*?)(```)', rep, text, flags=re.S)


from overrides import TEXT_FIX2, FENCE_FIX

TEXT_FIX = dict(TEXT_FIX2)
TEXT_FIX.update({
    (2017, 43, 'stem'): """已知计算 f(n) 的 C 语言函数 f1 如下：

```c
int f1(unsigned n) {
    int sum = 1, power = 1;
    for (unsigned i = 0; i <= n - 1; i++) {
        power *= 2;
        sum += power;
    }
    return sum;
}
```

将 f1 中的 int 都改为 float，可得到计算 f(n) 的另一个函数 f2。假设 unsigned 和 int 型数据都占 32 位，float 采用 IEEE 754 单精度标准。请回答下列问题。

（1）当 n = 0 时，f1 会出现死循环，为什么？若将 f1 中的变量 i 和 n 都定义为 int 型，则 f1 是否还会出现死循环？为什么？

（2）f1(23) 和 f2(23) 的返回值是否相等？机器数各是什么（用十六进制表示）？

（3）f1(24) 和 f2(24) 的返回值分别为 33554431 和 33554432.0，为什么不相等？

（4）f(31) = 2³¹ − 1，而 f(31) 的返回值却为 −1，为什么？若使 f1(n) 的返回值与 f(n) 相等，则最大的 n 是多少？

（5）f2(127) 的机器数为 7F80 0000H，对应的值是什么？若使 f2(n) 的结果不溢出，则最大的 n 是多少？若使 f2(n) 的结果精确（无舍入），则最大的 n 是多少？""",

    (2020, 14, 'explanation'): """按边界对齐、小端方式存储时，变量 a 的布局如下（a 的首地址为 2020 FE00H）：

| 地址 | 内容 |
| --- | --- |
| 2020 FE00H | x1 的低字节 |
| 2020 FE01H | x1 的高字节 |
| 2020 FE02H ~ FE03H | 填充（边界对齐） |
| 2020 FE04H | 00H |
| 2020 FE05H | 00H |
| 2020 FE06H | 34H |
| 2020 FE07H | 12H |

x2 的机器数为 12340000H，小端方式下按 00H、00H、34H、12H 依次存放，故 34H 所在存储单元地址为 2020 FE00H + 6 = 2020 FE06H。""",

    (2020, 27, 'explanation'): """由题表可得（资源 A、B 各 6 个）：

| 进程 | Max(A, B) | Allocation(A, B) | Need = Max − Allocation |
| --- | --- | --- | --- |
| P1 | (4, 4) | (2, 3) | (2, 1) |
| P2 | (3, 1) | (2, 1) | (1, 0) |
| P3 | (3, 4) | (1, 2) | (2, 2) |

此时 Available = (6, 6) − (5, 6) = (1, 0)。

- 只能满足 P2 的需求（Need(P2) = (1, 0) ≤ (1, 0)），执行完 P2 释放资源后 Available = (1, 0) + (2, 1) = (3, 1)；
- 只能满足 P1 的需求（Need(P1) = (2, 1) ≤ (3, 1)），执行完 P1 后 Available = (3, 1) + (2, 3) = (5, 4)；
- 可以满足 P3 的需求（Need(P3) = (2, 2) ≤ (5, 4)），执行完 P3 后 Available = (6, 6)。

故存在安全序列 P2, P1, P3。""",

    (2021, 41, 'answerText'): """（1）算法的基本设计思想

对于采用邻接矩阵存储的无向图，邻接矩阵每一行（列）中非零元素的个数就是该行（列）对应顶点的度。依次计算连通图 G 中各顶点的度，记录度为奇数的顶点个数，若个数为 0 或 2，则返回 1，否则返回 0。

（2）算法实现

```c
int IsExistEL(MGraph G) {
    int degree, i, j, count = 0;
    for (i = 0; i < G.numVertices; i++) {
        degree = 0;
        for (j = 0; j < G.numVertices; j++)
            degree += G.Edge[i][j];          // 依次计算各个顶点的度
        if (degree % 2 != 0) count++;        // 对度为奇数的顶点计数
    }
    if (count == 0 || count == 2) return 1;  // 存在 EL 路径
    else return 0;                           // 不存在 EL 路径
}
```

（3）算法的时间复杂度和空间复杂度

时间复杂度为 O(n²)，空间复杂度为 O(1)。""",
})

def replace_fences(text, fixes):
    """按代码块序号整体替换（fixes: {idx: code}）"""
    if not fixes:
        return text
    out, last, idx = [], 0, 0
    for m in re.finditer(r'```[^\n]*\n(.*?)```', text, re.S):
        if idx in fixes:
            out.append(text[last:m.start()])
            out.append('```c\n' + fixes[idx].strip('\n') + '\n```')
            last = m.end()
        idx += 1
    out.append(text[last:])
    return ''.join(out)


def apply_text_fix(qs, year):
    for q in qs:
        num = int(q['id'].split('-')[1])
        for f in ('stem', 'answerText', 'explanation'):
            if f not in q:
                continue
            fix = TEXT_FIX.get((year, num, f))
            if fix:
                q[f] = fix
            q[f] = replace_fences(q[f] or '', {i: c for (y, n, ff, i), c in FENCE_FIX.items()
                                               if (y, n, ff) == (year, num, f)})
            q[f] = polish_code(q[f] or '')
            q[f] = repair_tables(q[f] or '')
    return qs

def build_year(year, stats):
    text = load(year)
    single_blk, essay_blk, ans_blk = cut_sections(text)
    key = parse_single_answers(ans_blk)
    blk_ans, blk_exp, blk_essay = parse_answer_blocks(ans_blk)
    essay_ans = parse_essay_answers(ans_blk)
    for k, v in blk_essay.items():
        if len(v) > len(essay_ans.get(k, '')):
            essay_ans[k] = v
    order_key, order_exp = {}, {}
    letters = [a or b for a, b in re.findall(r'【\s*答\s*案\s*】\s*[：:]?\s*([A-D]{1,4})|【\s*】\s*([A-D]{1,4})', ans_blk)]
    if len(letters) >= 40 and len(key) < 40:
        order_key = {i + 1: letters[i] for i in range(40)}
        parts = re.split(r'【\s*解析\s*】', ans_blk)[1:]
        if len(parts) >= 40:
            order_exp = {i + 1: parts[i].strip() for i in range(40)}

    found = []            # (year, num, url, rel)

    def reg(seg, num, imgs_here):
        def rep(m):
            u = m.group(1)
            rel = f'images/{year}/{num}_{len(imgs_here)+1}{os.path.splitext(u)[1] or ".jpg"}'
            imgs_here.append(rel)
            found.append((year, num, u, rel))
            return f'[[img:{rel}]]'
        return IMG_RE.sub(rep, seg)

    qs, problems = [], []
    for num, blk in relaxed_split(single_blk, 1, 40):
        subject = SUBJ_BY_NUM[num]
        imgs_here = []
        blk2 = reg(blk, num, imgs_here)
        stem_raw, opts, tail = split_options(blk2)
        inline_ans, inline_exp = parse_inline_answer(blk2)
        answer = inline_ans or key.get(num) or blk_ans.get(num, '') or order_key.get(num, '')
        if not answer:
            problems.append((year, num, 'no-answer')); answer = ''
        if len(opts) < 2:
            problems.append((year, num, 'opts-图片型'))
            opts = [('A', 'A'), ('B', 'B'), ('C', 'C'), ('D', 'D')]
        elif len(opts) != 4:
            if len(MARKER.findall(blk2)) >= 2:      # 选项本身就是图片
                problems.append((year, num, 'opts-图片型'))
                opts = [('A', 'A'), ('B', 'B'), ('C', 'C'), ('D', 'D')]
            else:
                problems.append((year, num, f'opts{len(opts)}'))
        if (year, num) in DROP:
            stats['drop'] = stats.get('drop', 0) + 1
            continue
        if (year, num) in OVERRIDES:
            opts = list(zip('ABCD', OVERRIDES[(year, num)]['options']))
        # 题干中的图片标记 -> 题图；选项里的图片标记留在选项内，由界面渲染
        q_images = MARKER.findall(stem_raw)
        stem = MARKER.sub('', stem_raw).strip()
        if any(not o[1].strip() for o in opts) and MARKER.search(blk2):
            problems.append((year, num, 'opts-图片型'))
            opts = [('A', 'A'), ('B', 'B'), ('C', 'C'), ('D', 'D')]
        # 选项本身就是四张图：按出现顺序对号 A–D，题图挪进选项里
        if (year, num) in IMG_OPTIONS:
            marks = MARKER.findall(blk2)
            if len(marks) >= 4:
                opts = [(l, '[[img:%s]]' % m) for l, m in zip('ABCD', marks[:4])]
                q_images = []
                stem = clean(blk2.split('[[img:')[0]).strip()
                problems = [p for p in problems if p[:2] != (year, num)]
        chapter = classify(subject, stem + ' ' + ' '.join(o[1] for o in opts))
        exp_raw = inline_exp if (inline_exp and len(clean(inline_exp)) > 12) else (blk_exp.get(num, '') or order_exp.get(num, ''))
        exp = clean(reg(exp_raw, num, imgs_here)) if exp_raw else ''
        tags = ['真题', f'{year}真题']
        if len(exp) < 12:
            exp = f'考点：{chapter}。'
            tags.append('未附官方解析')
        stats['orig'] += 1 if len(exp) > 12 else 0
        qs.append({
            'id': f'T{year}-{num:02d}', 'subject': subject, 'chapter': chapter, 'type': 'single',
            'stem': stem, 'options': [o[1] for o in opts], 'answer': answer,
            'explanation': exp, 'difficulty': 2, 'score': 2, 'tags': tags,
            'images': list(dict.fromkeys(q_images)),
        })
    stats['single'] += len(qs)

    for num, blk in relaxed_split(essay_blk, 41, 47):
        subject = ESSAY_SUBJ[num]
        m = re.search(r'[（(]\s*(\d{1,2})\s*分\s*[）)]', blk[:120])
        score = int(m.group(1)) if m else 10
        body = re.sub(r'^\s*[（(]\s*\d{1,2}\s*分\s*[）)]\s*', '', blk).strip()
        inline = re.search(r'\n\s*#*\s*解答\s*[:：]', body)
        if inline:
            stem_part, sol = body[:inline.start()], body[inline.end():]
        else:
            stem_part, sol = body, essay_ans.get(num, '')
        imgs_here = []
        stem_part = reg(stem_part, num, imgs_here)
        q_images = MARKER.findall(stem_part)
        stem = clean(MARKER.sub('', stem_part)).strip()
        sol = reg(sol, num, imgs_here)
        sol_txt = clean(sol)
        # 截掉串到本年综合题里的下一年/下一章节内容（2009、2010 的 47 题曾带上整段选择题解析）
        sol_txt = re.split(r'\n\s*(?:20\d{2}\s*年全国硕士研究生|计算机学科专业基础综合试题|一、\s*单项选择题|二、\s*综合应用题)', sol_txt)[0].strip()
        sol_txt = re.sub(r'^[\s:：]+', '', sol_txt)
        if len(sol_txt) < 20:
            problems.append((year, num, 'no-solution'))
        qs.append({
            'id': f'T{year}-{num:02d}', 'subject': subject,
            'chapter': classify(subject, stem), 'type': 'essay',
            'stem': stem, 'answerText': sol_txt, 'explanation': '',
            'difficulty': 3, 'score': score,
            'tags': ['真题', f'{year}真题', '综合应用题'],
            'images': list(dict.fromkeys(q_images)),
        })
    stats['essay'] += sum(1 for q in qs if q['type'] == 'essay')
    return apply_text_fix(qs, year), found, problems

def main():
    os.makedirs(OUT, exist_ok=True)
    allimg, allprob = [], []
    stats = {'single': 0, 'essay': 0, 'orig': 0}
    for y in range(2009, 2022):
        qs, imgs, prob = build_year(y, stats)
        allimg += imgs; allprob += prob
        with open(os.path.join(OUT, f'{y}.json'), 'w', encoding='utf-8') as f:
            json.dump({'source': f'{y} 年全国硕士研究生招生考试 408 真题', 'year': y, 'questions': qs},
                      f, ensure_ascii=False, indent=1)
        print(f'{y}: {len(qs)} 题  单选{sum(1 for q in qs if q["type"]=="single")}  综合{sum(1 for q in qs if q["type"]=="essay")}  图{len(imgs)}')
    print(f'合计 {stats["single"]+stats["essay"]} 题（单选 {stats["single"]} / 综合 {stats["essay"]}），图片 {len(allimg)}，带官方解析的单选 {stats["orig"]}')
    if allprob:
        print('待修问题：')
        for p in allprob:
            print('  !', p)
    with open(os.path.join(HERE, 'images.json'), 'w', encoding='utf-8') as f:
        json.dump([{'year': y, 'num': n, 'url': u, 'rel': r} for y, n, u, r in allimg], f, ensure_ascii=False, indent=1)

if __name__ == '__main__':
    main()
