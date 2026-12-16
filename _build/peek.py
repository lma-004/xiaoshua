# -*- coding: utf-8 -*-
import sys, re, os
from parse import load, cut_sections, split_numbered, split_options, parse_answers

def peek(year, what):
    text = load(year)
    single, essay, answers = cut_sections(text)
    if what == 'ans':
        print(f'--- {year} 答案段前900字 ---')
        print(answers[:900])
    elif what == 'essay':
        print(f'--- {year} 综合题干 ---')
        print(essay[:1500])
    elif what.startswith('q'):
        n = int(what[1:])
        for num, t in split_numbered(single, 40):
            if num == n:
                print(f'--- {year} 第{n}题原文 ---')
                print(t[:800])
                h, o = split_options(t)
                print('HEAD:', h[:300])
                print('OPTS:', o)

if __name__ == '__main__':
    peek(int(sys.argv[1]), sys.argv[2])
