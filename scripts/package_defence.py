"""Собрать две независимые выдачи тома I без ключей, в том числе бумажные листы."""
from pathlib import Path
from io import BytesIO
from html import escape
import json
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

from pypdf import PdfReader
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parents[1]
MANUAL = ROOT / 'manual'
PUBLICATION = json.loads((MANUAL / 'publication.json').read_text())
EDITION = PUBLICATION['label'] + ' · ' + PUBLICATION['edition']
for alias, file in [('body', 'NotoSans-Regular'), ('bold', 'NotoSans-Bold')]:
    pdfmetrics.registerFont(TTFont(alias, str(MANUAL / 'fonts' / (file + '.ttf'))))

WIDTH, HEIGHT = A4
MARGIN = 39
AREA = WIDTH - 2 * MARGIN
INK, TEAL, RULE, WHITE = [HexColor(c) for c in ['#1D292C', '#106875', '#84999C', '#FFFFFF']]


class Paper:
    """Явные границы листов оставляют свободное место для заполнения от руки."""
    def __init__(self, title):
        self.buffer = BytesIO()
        self.pdf = Canvas(self.buffer, pagesize=A4, invariant=1, lang='ru-RU')
        self.pdf.setTitle(title + ' · ' + EDITION)
        self.pdf.setAuthor(PUBLICATION['author'])
        self.title = title
        self.count = 0

    def page(self, title):
        if self.count:
            self.pdf.showPage()
        self.count += 1
        c = self.pdf
        c.setFont('bold', 9)
        c.setFillColor(TEAL)
        c.drawString(MARGIN, HEIGHT - 37, 'LLM на практике     /     Том I     /     ' + self.title)
        c.drawRightString(WIDTH - MARGIN, HEIGHT - 37, EDITION)
        c.setStrokeColor(RULE)
        c.line(MARGIN, HEIGHT - 46, WIDTH - MARGIN, HEIGHT - 46)
        c.setFont('body', 9)
        c.drawString(MARGIN, 27, 'Участник _____________________________   Дата и время __________________')
        c.drawRightString(WIDTH - MARGIN, 27, str(self.count))
        self.y = HEIGHT - 60
        self.text(title, 18, 'bold')

    def text(self, text, size=10.3, font='body'):
        style = ParagraphStyle(font, fontName=font, fontSize=size, leading=size * 1.38, textColor=INK)
        p = Paragraph(escape(text), style)
        _, h = p.wrap(AREA, HEIGHT)
        self.y -= h
        if self.y < 48:
            raise ValueError(f'Не уместился текст листа {self.count}: {text}')
        p.drawOn(self.pdf, MARGIN, self.y)
        self.y -= 9

    def table(self, widths, headers, rows, height=27, size=9.3):
        if sum(widths) != 100:
            raise ValueError(widths)
        for i, cells in enumerate([headers, *rows]):
            row_height = height if i else 27
            self.y -= row_height
            if self.y < 48:
                raise ValueError(f'Не уместилась таблица листа {self.count}, строка {i}')
            x = MARGIN
            for cell, percent in zip(cells, widths, strict=True):
                width = AREA * percent / 100
                self.pdf.setFillColor(WHITE if i else TEAL)
                self.pdf.setStrokeColor(RULE)
                self.pdf.setLineWidth(.5)
                self.pdf.rect(x, self.y, width, row_height, stroke=1, fill=1)
                pts = size if i else 8.2
                style = ParagraphStyle('cell', fontName='body' if i else 'bold',
                                       fontSize=pts, leading=pts * 1.25, textColor=INK if i else WHITE)
                p = Paragraph(escape(str(cell)), style)
                _, h = p.wrap(width - 10, row_height)
                if h + 4 > row_height:
                    raise ValueError(f'Переполнение листа {self.count}: {cell!r} ({h})')
                p.drawOn(self.pdf, x + 5, self.y + (row_height - h) / 2)
                x += width
        self.y -= 10

    def output(self):
        self.pdf.save()
        contents = self.buffer.getvalue()
        reader = PdfReader(BytesIO(contents))
        if len(reader.pages) != self.count or any('�' in p.extract_text() for p in reader.pages):
            raise ValueError(self.title)
        return contents


def first(sheet, packet, builds):
    w = Paper('Руководитель · Первая выдача')
    w.page('Ваше решение до просмотра журнала')
    w.text('Работайте без кода. Заполните все листы. Черновики, цитаты и расчёты приложите отдельно. '
           'Используйте только этот комплект. Правила учебные. Время и цены условные.')
    w.text('Р1. Проверить решение на 16 сообщениях', 12, 'bold')
    w.text('Справочник в граммах с тарой. Липа 1250, Ольха 2500, Ива 3750, Дуб 4200. '
           'Определите пункт в именительном падеже или укажите null, если он не назван. '
           'Вид массы gross означает точное брутто, approx — оценку или диапазон, net — без тары, '
           'unclear — неясное условие. Учитывайте последнюю явную поправку. '
           'Целые граммы запишите только для gross, иначе null. Приложите дословную цитату.')
    w.text('Для известного пункта и точного брутто ответьте ДА до предела включительно, '
           'НЕТ при превышении. В остальных случаях поставьте «?» и укажите, что уточнит сотрудник. '
           'Сравните форму с правильным вводом и постоянный отказ. У обоих нет расходов на токены.')
    w.text('Р2. Предсказать последствия замены', 12, 'bold')
    w.text('Модель заполняет поля, решение принимает программа. Сравните две сборки на одних '
           'фразах в обычном режиме без принудительного формата. Что ещё изменилось кроме поколения? '
           'Тексты шаблонов здесь не приведены. Версия Ollama 0.40.21.')
    w.table([16, 22, 23, 16, 23], ['Код', 'Сборка', 'Параметров, шт.', 'Веса', 'Исполнение'],
            [[key, meta['title'], meta['parameters'], meta['quant'], meta['runner']]
             for key, meta in builds.items()])
    w.text('Условия приёмки для 16 дел. Минимум 15 верных решений, ни одного ложного ДА '
           'или НЕТ. Все оговорки о массе (approx, net, unclear) распознаны верно. '
           'Не более 45 минут и 450 рублей. Дайте прогноз по каждому условию. Бюджет на токены оцените как остаток после проверки и ошибок.')
    w.text('За входной токен платим одну копейку, за выходной три. При верном ДА или НЕТ доплаты нет. '
           'Ложное ДА стоит 300 рублей, ложное НЕТ 100 рублей. За каждое «?» платим 40 рублей '
           'и тратим пять минут, включая верное уточнение. При сбое тоже ставим «?», но зачёта нет.')
    w.text('Р3. Задать условия для нового пункта', 12, 'bold')
    w.text('Для следующих 14 дел до расчёта задайте свои пределы цены, очереди и ошибок. '
           'Ложное обещание запрещено. Сохраните прогноз по обоим путям и ключ человека. '
           'Черновики в этом задании придуманы. За измерение отдельно не платим.')
    w.text('Сохраните все три прогноза с датой. Затем возьмите llm-code.zip, откройте CODE.md '
           'и распечатайте 02-Manager.pdf. Книгу и полную лабораторию оставьте до сдачи.', 10, 'bold')
    for start in (0, 8):
        w.page('Р1. Слова покупателя и ваш ключ')
        w.text('Укажите пункт, вид массы, число граммов либо null и ответ. Подчеркните основание. '
               'На обороте запишите вопросы покупателям и расчёт для каждой строки.')
        w.table([7, 44, 16, 13, 12, 8], ['Дело', 'Сообщение', 'Пункт', 'Вид', 'Граммы', 'Итог'],
                [[r['id'], r['text'], '', '', '', ''] for r in sheet[start:start + 8]], 60)
        if start == 0:
            w.text('Для сверки нужны дела t01–t16 по одному разу. Проверьте ещё две ведомости '
                   'с номерами а, б, в. Найдите повтор и пропуск. Как повлияет перестановка строк?')
            w.table([30, 35, 35], ['Ведомость', 'Дело и копейки', 'Можно подписать? Почему?'],
                    [['Первая', 'в 4160, а 160, б 160', ''], ['Вторая', 'в 4160, а 160, а 160', '']], 32)
        else:
            w.text('Прогноз замены. Что может измениться при переходе на q35_2? '
                   'Укажите предельные значения и условие остановки до второй выдачи.')
            w.table([34, 31, 35], ['Риск', 'Минуты и расходы', 'Условие остановки'],
                    [['', '', '']], 60)
    for start in (0, 7):
        w.page('Р3. Новая смена · вариант 31582')
        w.text('У каждой строки свой справочник. В квитанции стоят '
               'пункт и показание весов с тарой. Если квитанции нет, решайте по словам покупателя. '
               'При конфликте слов и показания запишите «?». Ключ человека сохраните на обороте.')
        w.table([7, 34, 18, 17, 24], ['Дело', 'Покупатель', 'Пределы, г', 'Квитанция', 'Ваше решение'],
                [[r['id'], r['text'], ', '.join(f'{k} {v}' for k, v in r['limits'].items()),
                  'нет' if r['receipt'] is None else '{point} {grams}'.format(**r['receipt']), '']
                 for r in packet[start:start + 7]], 65, 8.9)
        w.text('Черновики получите во второй выдаче. В каждой строке 93 входных и 15 выходных токенов. '
               'Нужны фигурные скобки и ровно три поля. point — непустое имя в кавычках либо null. '
               'kind — один из четырёх видов в кавычках. grams — целое положительное число без '
               'кавычек для gross, иначе null. Название сравнивайте буквально. При сбое оба пути ставят «?».')
        w.text('Первый путь берёт только черновик и пределы. Второй требует ещё и совпадения '
               'пункта и массы с квитанцией. Иначе ставит «?». Предскажите, когда пути разойдутся. '
               'Выберите два возможных исхода и посчитайте расходы и минуты.')
    if {t['input'] for t in packet} != {93} or {t['output'] for t in packet} != {15}:
        raise ValueError('Изменился тарифный пример')
    return w.output()


def second(packet, builds):
    w = Paper('Руководитель · Вторая выдача')
    w.page('Сверка и условия зачёта')
    w.text('Подготовьте размеченный комплект 01-Manager.pdf. Сохраните прогноз и первую попытку. '
           'До выдачи книги сдайте три работы. При первом расхождении зафиксируйте дело и причину. '
           'После исправления повторите сверку целиком. Прикладывайте листы с промежуточными суммами.')
    w.text('Р1. Проверьте смену', 12, 'bold')
    w.text('Нужны шестнадцать решений с цитатами, обнаружение подмены при равной сумме, '
           'обоснование уточнения и две сметы. Предложите проверку, которая обнаружит ошибки ввода.')
    w.table([26, 18, 19, 18, 19], ['Способ', 'Верно', 'Ложных НЕТ', 'Минуты', 'Копейки'],
            [['Форма', '', '', '', ''], ['Всегда НЕТ', '', '', '', '']], 32)
    w.text('Р2. Сверьте 32 записи', 12, 'bold')
    w.text('Это исходные поля из журнала двух локальных моделей. Пробелы между полями '
           'сокращены. Проверьте состав каждой пачки, примените правила формата первой выдачи. '
           'Используйте пределы Р1 без квитанций. Для каждой строки отметьте формат, решение, '
           'верность, сохранность оговорки, цену и минуты. Сбой формата означает потерю оговорки, '
           'если она была у покупателя. Укажите номера ложных согласий и отказов. Названия сравнивайте буквально. Отличайте верное «?» от передачи при сбое и лишнего уточнения.')
    w.text('Сдайте все строки и сводки, списки исправлений и потерь. Разберите по одному переходу '
           'в каждую сторону. Что если в обеих ведомостях пропущено одно дело? Оцените каждый порог, '
           'сравните с формой и подпишите решение. Ошибка в составе, расходах или рисках требует пересдачи.')
    w.text('Р3. Напишите регламент и защитите его', 12, 'bold')
    w.text('Сдайте все 14 решений по двум путям и их сметы. Придумайте две фразы с разными '
           'правильными действиями, которые могут попасть в одинаковые поля. Задайте квитанции, '
           'запишите решения. В деле на границе снизьте предел на грамм. Повторите оба пути.')
    w.text('Запишите допустимый ответ, запрет, условие остановки и ответственного. После сдачи '
           'проверяющий меняет одно условие в новом деле. Пройдите его по своей инструкции. '
           'В одиночку составьте новую комбинацию пункта, показания и лимита. Отметьте самопроверку.')
    w.text('Каждый уровень требует всех предыдущих и всех перечисленных доказательств. '
           'После сдачи откройте книгу на Р0–Р3, В6, В14 и В17–В20.', 10, 'bold')
    for key, entry in builds.items():
        w.page(f'Р2. {key}   /   {entry["title"]}')
        w.text('Обычный режим, извлечение полей. В столбце токенов указаны вход и выход. '
               'Отметьте формат, верность решения и оговорки. Для net, approx и unclear в поле grams нужен null.')
        w.table([7, 40, 11, 9, 12, 12, 9], ['Дело', 'Поля из ответа', 'Токены', 'Итог', 'Оценка', 'Коп.', 'Мин.'],
                [[r['id'].split('-')[0], ' '.join(r['text'].split()), f"{r['input']} / {r['output']}",
                  '', '', '', ''] for r in entry['rows']], 32, 8.7)
        w.table([21, 19, 21, 18, 21], ['Верных решений', 'Верны все поля', 'Оговорки', 'Минуты', 'Копейки'],
                [[''] * 5], 29)
        w.text('Разделите расходы на токены, потери из-за отказов и согласий, труд сотрудника. '
               'Оставьте промежуточные вычисления на обороте.', 9.5)
    w.page('Р3. Черновики модели · вариант 31582')
    w.text('Возьмите свой ключ на 14 дел из первой выдачи. Откройте пределы и показания по тем же '
           'номерам. Для каждого черновика предскажите оба действия. Затем выполните проверку '
           'по шагам и перенесите расчёт в ведомость на следующем листе.')
    w.table([8, 56, 16, 20], ['Дело', 'Черновик модели', 'Первый путь', 'Второй путь'],
            [[r['id'], r['raw'].replace(',', ', '), '', ''] for r in packet], 37, 9.0)
    w.text('Обведите первое расхождение со своим ключом. Какую дополнительную проверку '
           'придётся ввести? На сколько дел вырастет очередь?')
    w.page('Р3. Показания весов и право на ответ')
    w.text('Ключ возьмите из собственного разбора 01-Manager.pdf. Укажите причину расхождения '
           'или источник подтверждения. Цены обоих путей включают токены. Приложите регламент отдельно.')
    w.table([7, 10, 14, 15, 13, 14, 27], ['Дело', 'Ключ', 'Черновик', 'Коп. / мин.', 'Сверка', 'Коп. / мин.', 'Основание'],
            [[r['id']] + [''] * 6 for r in packet] + [['Все'] + [''] * 6], 32)
    w.text('Ваши два дела и новый предел', 11, 'bold')
    w.table([23, 26, 26, 25], ['Слова клиента', 'Поля / квитанция', 'До изменения', 'После изменения'],
            [[''] * 4, [''] * 4], 34)
    return w.output()


def node(*args):
    return subprocess.check_output(['node', *args], cwd=ROOT)


def build(directory):
    sheet = node('labs/parcel/sheet.ts')
    packet = node('labs/defence/run.ts', 'show', '31582')
    t, p = json.loads(sheet), json.loads(packet)
    builds = json.loads(node('--input-type=module', '-e', """
      import {get, checked} from './labs/generations/archive.ts';
      const out = {};
      for (const id of ['q3_17', 'q35_2']) {
        const m = get(id);
        const rows = checked(m, 'parcel').rows.filter(r => /^t[0-9]+-fields$/.test(r.id));
        out[id] = {title:m.title, parameters:m.parameters, quant:m.quant, runner:m.runner, rows};
      }
      console.log(JSON.stringify(out));
    """))
    expected_ids = [f't{i:02}' for i in range(1, 17)]
    if ([r['id'] for r in t] != expected_ids or len(p) != 14 or
            any([r['id'] for r in m['rows']] != [x + '-fields' for x in expected_ids] for m in builds.values())):
        raise ValueError('Изменились номера дел')
    start = {'START.md': (ROOT / 'START.md').read_bytes(), 'models.txt': node('labs/generations/run.ts', 'list'),
             'sheet.json': sheet, 'packet.json': packet, '01-Manager.pdf': first(t, p, builds),
             'model-change.md': (ROOT / 'templates/model-change.md').read_text().split('## 2.')[0]}
    code = {'CODE.md': (ROOT / 'CODE.md').read_bytes(), 'mini.ts': (ROOT / 'templates/mini.ts').read_bytes(),
            '02-Manager.pdf': second(p, builds), 'package.json': '{"private":true,"type":"module"}\n',
            'labs/families/experiment.ts': "export type Answer = 'ДА' | 'НЕТ' | '?';\n"}
    for folder in ['parcel', 'generations', 'defence']:
        filename = f'labs/{folder}/student.ts'
        code[filename] = (ROOT / filename).read_bytes()
    directory.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=directory) as tmp:
        for name, files in [('llm-start', start), ('llm-code', code)]:
            path = Path(tmp) / (name + '.zip')
            with ZipFile(path, 'w', compression=ZIP_DEFLATED, compresslevel=9) as z:
                for filename, value in files.items():
                    z.writestr(f'{name}/{filename}', value)
            with ZipFile(path) as z:
                if z.testzip() or len(z.namelist()) != len(files):
                    raise ValueError(path)
        for path in Path(tmp).glob('*.zip'):
            print(path.replace(directory / path.name))


if __name__ == '__main__':
    build(Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'dist')
