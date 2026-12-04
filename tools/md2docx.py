#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Markdown → Word (.docx) 转换器（够本项目用，不追求完整 CommonMark）

支持：# 标题(1-4)、表格、代码块(```)、无序/有序列表、引用、水平线、
      **粗体**、`行内代码`、普通段落。

用法：
    python md2docx.py <input.md> <output.docx> ["文档标题"]
"""
import re
import sys
from docx import Document
from docx.shared import Pt, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

CN_FONT = '微软雅黑'
MONO_FONT = 'Consolas'


def set_run_font(run, name=CN_FONT, size=None, bold=None, color=None):
    run.font.name = name
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn('w:rFonts'))
    if rfonts is None:
        rfonts = OxmlElement('w:rFonts')
        rpr.append(rfonts)
    rfonts.set(qn('w:eastAsia'), name)
    rfonts.set(qn('w:ascii'), name)
    rfonts.set(qn('w:hAnsi'), name)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.font.bold = bold
    if color is not None:
        run.font.color.rgb = RGBColor(*color)


def shade(element, hex_color):
    """给段落或单元格加底纹"""
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), hex_color)
    element.append(shd)


def add_inline_runs(par, text, base_size=10.5):
    """处理 **粗体** 和 `行内代码`"""
    tokens = re.split(r'(\*\*.+?\*\*|`[^`]+`)', text)
    for tk in tokens:
        if not tk:
            continue
        if tk.startswith('**') and tk.endswith('**') and len(tk) > 4:
            r = par.add_run(tk[2:-2])
            set_run_font(r, size=base_size, bold=True)
        elif tk.startswith('`') and tk.endswith('`') and len(tk) > 2:
            r = par.add_run(tk[1:-1])
            set_run_font(r, name=MONO_FONT, size=base_size - 0.5, color=(0xC0, 0x39, 0x2B))
        else:
            r = par.add_run(tk)
            set_run_font(r, size=base_size)


def add_code_block(doc, lines):
    for i, line in enumerate(lines):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.left_indent = Cm(0.4)
        p_pr = p._p.get_or_add_pPr()
        shade(p_pr, 'F4F5F7')
        r = p.add_run(line if line else ' ')
        set_run_font(r, name=MONO_FONT, size=9, color=(0x24, 0x29, 0x2E))
    # 代码块后留一点空隙
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(4)
    spacer.paragraph_format.space_before = Pt(0)


def add_table(doc, rows):
    if not rows:
        return
    header = [c.strip() for c in rows[0].strip().strip('|').split('|')]
    body = []
    for raw in rows[2:]:          # rows[1] 是 |---|---| 分隔行
        body.append([c.strip() for c in raw.strip().strip('|').split('|')])

    table = doc.add_table(rows=1, cols=len(header))
    table.style = 'Table Grid'
    table.alignment = WD_TABLE_ALIGNMENT.CENTER

    hdr = table.rows[0].cells
    for i, h in enumerate(header):
        hdr[i].text = ''
        p = hdr[i].paragraphs[0]
        add_inline_runs(p, h, base_size=9.5)
        for r in p.runs:
            r.font.bold = True
        shade(hdr[i]._tc.get_or_add_tcPr(), 'E8EAED')

    for row in body:
        cells = table.add_row().cells
        for i, val in enumerate(row[:len(header)]):
            cells[i].text = ''
            p = cells[i].paragraphs[0]
            add_inline_runs(p, val, base_size=9.5)

    doc.add_paragraph().paragraph_format.space_after = Pt(4)


def convert(md_path, docx_path, title=None):
    with open(md_path, 'r', encoding='utf-8') as f:
        lines = f.read().split('\n')

    doc = Document()

    # 页面：A4 + 窄边距
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin = sec.right_margin = Cm(2.2)
    sec.top_margin = sec.bottom_margin = Cm(2.0)

    # 基础样式
    normal = doc.styles['Normal']
    normal.font.name = CN_FONT
    normal.font.size = Pt(10.5)
    normal.element.rPr.rFonts.set(qn('w:eastAsia'), CN_FONT)

    if title:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(title)
        set_run_font(r, size=20, bold=True)

    i = 0
    n = len(lines)
    while i < n:
        line = lines[i]
        stripped = line.strip()

        # 空行
        if not stripped:
            i += 1
            continue

        # 代码块
        if stripped.startswith('```'):
            i += 1
            buf = []
            while i < n and not lines[i].strip().startswith('```'):
                buf.append(lines[i])
                i += 1
            i += 1
            add_code_block(doc, buf)
            continue

        # 表格
        if stripped.startswith('|') and i + 1 < n and re.match(r'^\s*\|[\s:|-]+\|\s*$', lines[i + 1]):
            buf = []
            while i < n and lines[i].strip().startswith('|'):
                buf.append(lines[i])
                i += 1
            add_table(doc, buf)
            continue

        # 水平线
        if re.match(r'^\s*(-{3,}|\*{3,}|_{3,})\s*$', stripped):
            p = doc.add_paragraph()
            p_pr = p._p.get_or_add_pPr()
            pbdr = OxmlElement('w:pBdr')
            bottom = OxmlElement('w:bottom')
            bottom.set(qn('w:val'), 'single')
            bottom.set(qn('w:sz'), '6')
            bottom.set(qn('w:color'), 'CCCCCC')
            pbdr.append(bottom)
            p_pr.append(pbdr)
            i += 1
            continue

        # 标题
        m = re.match(r'^(#{1,6})\s+(.*)$', stripped)
        if m:
            level = len(m.group(1))
            text = m.group(2)
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(12 if level <= 2 else 8)
            p.paragraph_format.space_after = Pt(4)
            sizes = {1: 18, 2: 15, 3: 13, 4: 11.5, 5: 11, 6: 11}
            r = p.add_run(re.sub(r'\*\*(.+?)\*\*', r'\1', text))
            set_run_font(r, size=sizes.get(level, 11), bold=True,
                         color=(0x1A, 0x1A, 0x1A) if level <= 2 else (0x33, 0x33, 0x33))
            i += 1
            continue

        # 引用
        if stripped.startswith('>'):
            buf = []
            while i < n and lines[i].strip().startswith('>'):
                buf.append(re.sub(r'^\s*>\s?', '', lines[i]))
                i += 1
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.6)
            p_pr = p._p.get_or_add_pPr()
            pbdr = OxmlElement('w:pBdr')
            left = OxmlElement('w:left')
            left.set(qn('w:val'), 'single')
            left.set(qn('w:sz'), '18')
            left.set(qn('w:space'), '8')
            left.set(qn('w:color'), 'B0B7C3')
            pbdr.append(left)
            p_pr.append(pbdr)
            add_inline_runs(p, '\n'.join(buf), base_size=9.5)
            i += 1
            continue

        # 列表（无序 / 有序 / 复选框）
        m_ul = re.match(r'^(\s*)[-*+]\s+(.*)$', line)
        m_ol = re.match(r'^(\s*)(\d+)[.)]\s+(.*)$', line)
        if m_ul or m_ol:
            indent = len((m_ul or m_ol).group(1))
            style = 'List Bullet' if m_ul else 'List Number'
            content = m_ul.group(2) if m_ul else m_ol.group(3)
            # 复选框
            box = ''
            if content.startswith('[ ] '):
                box, content = '☐ ', content[4:]
            elif content.startswith('[x] ') or content.startswith('[X] '):
                box, content = '☑ ', content[4:]
            p = doc.add_paragraph(style=style)
            p.paragraph_format.left_indent = Cm(0.6 + indent * 0.25)
            p.paragraph_format.space_after = Pt(2)
            if box:
                r0 = p.add_run(box)
                set_run_font(r0, size=10.5)
            add_inline_runs(p, content)
            i += 1
            continue

        # 普通段落
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(4)
        add_inline_runs(p, stripped)
        i += 1

    doc.save(docx_path)
    return docx_path


if __name__ == '__main__':
    if len(sys.argv) < 3:
        print('用法: python md2docx.py <input.md> <output.docx> [标题]')
        sys.exit(1)
    out = convert(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
    print('OK ->', out)
