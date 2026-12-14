"""Лаборатория с малым трансформером. Рисунки читают запись численного опыта."""
import html
import json
from math import log2
from pathlib import Path
import re
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.platypus import Flowable, Paragraph, PageBreak, Table, TableStyle

HERE = Path(__file__).resolve().parent
RUN = json.loads((HERE.parent / 'labs/selector/results.json').read_text())
SEEDS = RUN['seeds']
INK = '#252B2B'
TEAL = '#106875'
OCHRE = '#A64D19'
BLUE = '#3757A8'
GROUPS = [
    'Маленький трансформер',
    'Математика модели',
    'Корпус и прямой проход',
    'Градиент и обучение',
    'Перенос и запоминание',
    'Дообучение и дистилляция',
    'Уверенность и рассуждение',
    'Что меняет ответ',
]


def key(code):
    return 'selector-' + code[1:].replace('.', '-')


def fmt(v, places=3):
    return f'{v:.{places}f}'.replace('.', ',').replace('-', '−')


class Chart(Flowable):
    def __init__(self, kind, width):
        super().__init__()
        self.kind = kind
        self.width, self.height = width, 172
        self.spaceBefore, self.spaceAfter = 5, 10

    def label(self, x, y, text, color=INK, size=8.6, align='left', bold=False):
        c = self.canv
        c.setFillColor(colors.HexColor(color))
        c.setFont('NotoBold' if bold else 'Noto', size)
        {'left': c.drawString, 'center': c.drawCentredString, 'right': c.drawRightString}[align](x, y, text)

    def graph(self, labels, lines, limit, digits, title):
        c = self.canv
        self.label(12, 151, title, bold=True)
        x0 = 48
        ticks = labels if self.kind in ('sft', 'cal') else [log2(1 + t) for t in labels]
        def x(i):
            fraction = (ticks[i] - ticks[0]) / (ticks[-1] - ticks[0])
            return x0 + (self.width - x0 - 26) * fraction
        def y(n):
            return 30 + 95 * n / limit
        for i in range(5):
            level = i * limit / 4
            c.setLineWidth(.5)
            c.setStrokeColor(colors.HexColor('#D7DCD5'))
            c.line(x0, y(level), self.width - 18, y(level))
            self.label(x0 - 7, y(level) - 3, fmt(level, digits), align='right')
        for i, label in enumerate(labels):
            self.label(x(i), 13, str(label).replace('.', ','), align='center')
        for n, (name, data) in enumerate(lines):
            color = [TEAL, OCHRE, BLUE][n]
            self.label(222 + 86 * n, 151, name, color, bold=True)
            c.setStrokeColor(colors.HexColor(color))
            c.setFillColor(colors.HexColor(color))
            c.setLineWidth(1.6)
            if n == 1:
                c.setDash(4, 2)
            elif n == 2:
                c.setDash(1, 2)
            c.line(201 + 86*n, 154, 216 + 86*n, 154)
            for i in range(1, len(data)):
                c.line(x(i-1), y(data[i-1]), x(i), y(data[i]))
            c.setDash()
            for i, v in enumerate(data):
                assert 0 <= v <= limit
                if n == 1:
                    c.rect(x(i)-2.4, y(v)-2.4, 4.8, 4.8, stroke=0, fill=1)
                else:
                    c.circle(x(i), y(v), 2.7 if n == 0 else 1.8, stroke=0, fill=1)

    def draw(self):
        c = self.canv
        c.setFillColor(colors.white)
        c.rect(0, 0, self.width, self.height, fill=1, stroke=0)
        if self.kind in ('clean', 'random', 'noise', 'noPosition'):
            series = (SEEDS[0] if self.kind == 'clean' else RUN)[self.kind]['curve']
            lines = [('Обучение', [row['train']['nll'] for row in series]),
                     ('Проверка', [row['valid']['nll'] for row in series])]
            self.graph([r['step'] for r in series], lines, 16 if self.kind == 'random' else 3.2,
                       1, 'Средние потери по шагам')
        elif self.kind == 'sft':
            post = SEEDS[0]['post']
            self.graph([r['step'] for r in post['full']['curve']],
                       [(label, [r['loss'] for r in post[k]['curve']])
                        for label, k in [('Все веса', 'full'), ('Выход', 'head'), ('LoRA', 'adapter')]],
                       2, 1, 'Потери SFT по шагам')
        elif self.kind == 'cal':
            rows = [s['calibration']['grid'] for s in SEEDS]
            self.graph([r['t'] for r in rows[0]],
                       [('Старт ' + str(s['seed']), [r['nll'] for r in data])
                        for s, data in zip(SEEDS, rows)], 6, 1, 'Потери при разных T')
        elif self.kind == 'split':
            for a in range(6):
                self.label(60 + a*27, 147, str(a), align='center', bold=True)
                self.label(32, 125 - 21*a, str(a), align='center', bold=True)
                for b in range(6):
                    same = (a // 2 == b // 2 and a != b)
                    other = ((a-1) % 6 // 2 == (b-1) % 6 // 2 and a != b)
                    bg = '#F6D8BA' if same else '#BFDDE3' if other else '#E6EADC'
                    c.setFillColor(colors.HexColor(bg))
                    c.rect(48+b*27, 120-a*21, 25, 19, fill=1, stroke=0)
                    self.label(60+b*27, 125-a*21, 'Т' if same else 'П' if other else 'У', align='center')
            self.label(242, 142, 'Строки — левая ячейка', bold=True)
            self.label(242, 126, 'Столбцы — правая ячейка', bold=True)
            for j, line in enumerate(('У   Обучение, 24 пары', 'П   Проверка, 6 пар',
                                       'Т   Тест, 6 пар', 'На каждую пару две команды')):
                self.label(242, 95 - 21*j, line, size=9.5)
        elif self.kind == 'trace':
            self.label(12, 150, 'Один вход, шесть кодов ответа', bold=True)
            for i in range(6):
                self.label(116 + 64*i, 127, str(i), align='center', bold=True)
            for j, row in enumerate(RUN['traces']):
                y = 102 - 35*j
                self.label(13, y-2, 'Шаг ' + str(8*j), bold=True)
                for i, p in enumerate(row['p']):
                    x = 116 + 64*i
                    c.setFillColor(colors.HexColor('#E6F2F0'))
                    c.rect(x-29, y - 12, 58, 28, fill=1, stroke=0)
                    c.setFillColor(colors.HexColor(TEAL))
                    c.rect(x-29, y - 12, 58*p, 4, fill=1, stroke=0)
                    self.label(x, y-1, fmt(p), align='center', bold=p == max(row['p']))
        elif self.kind == 'states':
            self.label(12, 150, 'Координаты состояния команды после 16 шагов', bold=True)
            for i in range(12):
                self.label(96+i*33, 126, str(i), align='center')
            r = RUN['traces'][2]
            for j, (name, data) in enumerate([('Вход', r['x'][2]), ('Голова', r['message']),
                                               ('Сумма', r['residual']), ('После FFN', r['hidden'])]):
                y = 105 - j*27
                self.label(12, y-2, name, bold=True)
                for i, v in enumerate(data):
                    x = 96 + 33*i
                    c.setFillColor(colors.linearlyInterpolatedColor(
                        colors.white, colors.HexColor('#6CB4BE' if v >= 0 else '#EAA665'),
                        0, 5.5, abs(v)))
                    c.rect(x-16, y-9, 31, 22, fill=1, stroke=0)
                    self.label(x, y-1, fmt(v, 1), size=8, align='center')
        else:
            raise ValueError(self.kind)


def block(api, source, formula=False):
    b = api.base
    font, size = ('MathSymbols', 11.3) if formula else ('NotoMono', 9.8)
    for line in source:
        assert all(ord(ch) in pdfmetrics.getFont(font).face.charWidths for ch in line), line
        assert pdfmetrics.stringWidth(line, font, size) < b.CONTENT - 28, line
    body = Paragraph('<br/>'.join(html.escape(line).replace(' ', '&nbsp;') for line in source),
                     b.style('selector-block', fontName=font, fontSize=size, leading=16, spaceAfter=0))
    table = Table([[body]], colWidths=[b.CONTENT])
    table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), b.PALE if formula else colors.HexColor('#E3F2F1')),
        ('LEFTPADDING', (0, 0), (-1, -1), 13),
        ('TOPPADDING', (0, 0), (-1, -1), 11),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 11),
    ]))
    table.spaceAfter = 11
    return table


def pages(api, filename='selector.md'):
    b = api.base
    text = (HERE / filename).read_text()
    chapters = re.split('^# ', text, flags=re.M)[1:]
    style = b.style('selector-body', fontSize=11.1, leading=17.6, spaceAfter=10)
    out = []
    for chapter in chapters:
        head, content = chapter.strip().split('\n', 1)
        code, title = head.split(' ', 1)
        if code.startswith(('Р', 'С')):
            if code.startswith('Р'):
                group = 'Сверка ведомости' if code == 'Р0' else 'Защита руководителя'
                anchor = 'paper-' + code[1:]
            else:
                group = 'Практикум трилогии'
                anchor = 'series-' + code[1:]
            label = code + '  /  ' + group
        elif code.startswith('В'):
            label = code + '  /  Выпускная работа'
            anchor = 'parcel-' + code[1:]
        else:
            group = GROUPS[int(code[1])]
            label = code + '  /  ' + (group if int(code[1]) else 'Маршрут лаборатории')
            anchor = key(code)
        parts = re.split(r'\n\s*\n', content.strip())
        out.extend([PageBreak(), Paragraph(b.esc(label.upper()), api.KICKER),
                    api.ManualHeading(label, title, anchor), api.mpara(parts[0], api.DECK)])
        for para in parts[1:]:
            if para.startswith('## '):
                out.append(api.subhead(para[3:]))
            elif para.startswith(('= ', '> ')):
                out.append(block(api, [line[2:] for line in para.splitlines()], para.startswith('=')))
            elif para.startswith('|'):
                body = [line.strip('|').split('|') for line in para.splitlines()]
                widths = [int(x) / 100 for x in body[0]]
                assert abs(sum(widths) - 1) < .001 and all(len(row) == len(widths) for row in body), head
                out.append(api.matrix(body[1], body[2:], widths))
            elif para.startswith('! '):
                name, body = para[2:].split(' / ', 1)
                out.append(api.note(name, body, 'amber'))
            elif para.startswith('@'):
                kind, caption = para[1:].split(' ', 1)
                out.extend([Chart(kind, b.CONTENT), api.mpara(caption, b.CAPTION)])
            elif para.startswith('~ '):
                out.append(b.reference_para(para[2:]))
            elif para.startswith('>>'):
                rows = []
                for group_id in range(1, 8):
                    target = f'selector-{group_id}-1'
                    page = getattr(api, 'LAB_MAP', {}).get(target, '00')
                    rows.append([Paragraph(f'<link href="#manual-{target}" color="#126273">'
                                           f'М{group_id}  /  {GROUPS[group_id]}</link>', style),
                                 Paragraph(str(page), api.SUBHEAD)])
                table = Table(rows, colWidths=[b.CONTENT-36, 36], hAlign='LEFT')
                table.setStyle(TableStyle([
                    ('LINEBELOW', (0, 0), (-1, -1), .5, b.RULE),
                    ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
                    ('TOPPADDING', (0, 0), (-1, -1), 5),
                    ('BOTTOMPADDING', (0, 0), (-1, -1), 5)]))
                table.spaceAfter = 12
                out.append(table)
            else:
                out.append(api.mpara(para, style))
    return out
