#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""md2docx.py 边界测试：拿最容易炸的输入打它"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from md2docx import convert

CASES = {
    'empty': '',
    'only_heading': '# 只有标题\n',
    'unclosed_code': '```js\nconst a = 1\n',
    'table_header_only': '| A | B |\n|---|---|\n',
    'table_no_separator': '| A | B |\n| 1 | 2 |\n',
    'nested_list': '- 一级\n  - 二级\n1. 有序\n2. 第二\n',
    'quote_only': '> 引用内容\n> 第二行\n',
    'hr_only': '---\n',
    'inline_mix': '文本 **加粗** 与 `代码` 混排。\n',
    'cjk_long_line': '中文' * 500 + '\n',
    'checkbox_list': '- [ ] 待办\n- [x] 已完成\n',
}

tmp = tempfile.mkdtemp(prefix='md2docx_test_')
fails = 0
for name, content in CASES.items():
    md = os.path.join(tmp, name + '.md')
    dx = os.path.join(tmp, name + '.docx')
    with open(md, 'w', encoding='utf-8') as f:
        f.write(content)
    try:
        convert(md, dx, '测试')
        size = os.path.getsize(dx)
        assert size > 0, 'docx 是 0 字节'
        print(f'  OK   {name:22s} {size:7d} bytes')
    except Exception as e:
        fails += 1
        print(f'  FAIL {name:22s} {type(e).__name__}: {e}')

# 真实文档回归：两份产出必须仍能正常生成
real = [
    ('小程序开发需求与技术规格.md', 'regress_spec.docx'),
    ('给WorkBuddy的开工提示词.md', 'regress_prompt.docx'),
]
root = r'E:\lyriclick\docs'
for src, dst in real:
    sp = os.path.join(root, src)
    if not os.path.exists(sp):
        print(f'  SKIP {src} (不存在)')
        continue
    try:
        out = os.path.join(tmp, dst)
        convert(sp, out, '回归')
        print(f'  OK   回归 {src:24s} {os.path.getsize(out):7d} bytes')
    except Exception as e:
        fails += 1
        print(f'  FAIL 回归 {src}: {type(e).__name__}: {e}')

print(f'\n结果：{"全部通过" if fails == 0 else str(fails) + " 个失败"}')
print('临时目录:', tmp)
sys.exit(1 if fails else 0)
