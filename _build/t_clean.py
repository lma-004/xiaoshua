import sys
sys.path.insert(0, r'C:\Users\28911\Documents\408刷题\_build')
import build
print(repr(build.clean('<table><tr><td>data</td><td>link</td></tr></table>')))
print(repr(build.table_to_text('<table><tr><td>data</td><td>link</td></tr></table>')))
print('TABLE_RE', build.TABLE_RE.pattern)
s = open(r'C:\Users\28911\Documents\408刷题\_build\raw\2009.md', encoding='utf-8').read()
i = s.find('结点结构为')
print(repr(build.clean(s[i:i+120])))
