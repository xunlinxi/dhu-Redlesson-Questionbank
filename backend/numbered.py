"""Parse numbered questions in document order, keeping option continuations in their block."""
import re

NUMBER = re.compile(r'^(\d+)\s*[.．、)）]\s*')
SECTION = re.compile(r'^(?:[一二三四五六七八九十\d]+[、.．]\s*)?(单项选择题|多项选择题|单选题|多选题|判断题)\s*[:：]?$')
CHAPTER = re.compile(r'^(?:导\s*论$|第[一二三四五六七八九十百\d]+章)')
LETTERS = str.maketrans('ＡＢＣＤＥＦＧＨａｂｃｄｅｆｇｈ', 'ABCDEFGHabcdefgh')
OPTION = re.compile(r'(?<![A-Za-z])([A-Ha-h])(?:[ \t]*[.．、:：)）]\s*|(?<!\S.)(?=\s|[0-9\u3400-\u9fff《“]))')
TOKEN = r'[A-Ha-h](?:[\s、，,；;]*[A-Ha-h])*|对|错|正确|错误|√|×|✓|✗|true|false'
BRACKET = re.compile(r'[（(]\s*(' + TOKEN + r')\s*[）)]', re.I)
EXPLICIT = re.compile(r'(?:正确|参考)?答案\s*[:：]\s*(' + TOKEN + r')\s*$', re.I)
TRAILING_MULTI = re.compile(r'(?:(?<=[:：])[ \t]*|(?<=[)）])[ \t]+)([A-H]{2,8})$')


def blocks(lines):
    chapter, kind = '默认章节', 'single'
    current = None
    for line in lines:
        line = line.strip().translate(LETTERS)
        if not line:
            continue
        section, number = SECTION.match(line), NUMBER.match(line)
        if section or CHAPTER.match(line) or number:
            if current:
                yield current
                current = None
            if section:
                label = section[1]
                kind = 'judge' if label == '判断题' else 'multi' if label.startswith('多') else 'single'
            elif number:
                current = (chapter, kind, number[1], [line[number.end():]])
            else:
                chapter = re.sub(r'\s+', ' ', line) if not re.fullmatch(r'导\s*论', line) else '导论'
        elif current:
            current[3].append(line)
    if current:
        yield current


def parse_block(chapter, kind, number, lines, bank, *, allow_unkeyed=False):
    text = '\n'.join(lines)
    explicit = EXPLICIT.search(text)
    if explicit:
        text = text[:explicit.start()].rstrip()
    masked = BRACKET.sub(lambda match: '\uFFFC' * len(match[0]), text)
    markers = []
    for marker in OPTION.finditer(masked):
        # A bare letter inside prose (e.g. 适用 A国刑法) is not another option.
        if len(marker[0]) == 1 and marker[1].upper() != chr(ord('A') + len(markers)):
            continue
        markers.append(marker)
    stem = text[:markers[0].start()] if markers else text
    matches = list(BRACKET.finditer(stem))
    answer = explicit[1] if explicit else matches[-1][1] if matches else ''
    if matches:
        m = matches[-1]
        stem = stem[:m.start()] + '（  ）' + stem[m.end():]
    options = {}
    for i, marker in enumerate(markers):
        key = marker[1].upper()
        if key in options:
            raise ValueError('重复选项 ' + key)
        options[key] = clean(text[marker.end():markers[i+1].start() if i+1 < len(markers) else None])
    if kind == 'multi' and not answer:
        # Some review sheets put the key after a colon or a parenthetical note.
        # Match only the end of the stem, and verify each letter against actual options.
        suffix = TRAILING_MULTI.search(stem.rstrip())
        if suffix and len(set(suffix[1])) == len(suffix[1]) and set(suffix[1]) <= options.keys():
            answer = suffix[1]
            stem = stem[:suffix.start(1)]
    if answer.lower() in ('正确','对','√','✓','true','错误','错','×','✗','false'):
        kind = 'judge'
        answers = ['对' if answer.lower() in ('正确','对','√','✓','true') else '错']
    else:
        answers = list(dict.fromkeys(re.findall('[A-H]', answer.upper())))
    unkeyed = (allow_unkeyed and not answer and kind == 'multi' and number == '103'
               and clean(stem) == '坚持（）是保障和改善民生的重要方针。'
               and options == {'A': '尽力而为', 'B': '量力而行', 'C': '守住底线', 'D': '完善制度'})
    if unkeyed:
        answers = ['无']
    if not clean(stem) or not answers:
        raise ValueError('缺少题干或答案')
    if kind == 'judge':
        if options or answers not in (['对'], ['错']):
            raise ValueError('判断题格式不完整')
    elif (len(options) < 2 or list(options) != list('ABCDEFGH'[:len(options)])
          or not all(options.values()) or (not unkeyed and not set(answers) <= options.keys())):
        raise ValueError('选项不连续、为空或与答案不符：' + ''.join(options))
    elif len(answers) > 1:
        kind = 'multi'
    return dict(question=clean(stem), options=options, answer=answers, type=kind, bank=bank, chapter=chapter)


def clean(value):
    value = re.sub(r'(?<=[\u3400-\u9fff])\s*\n\s*(?=[\u3400-\u9fff])', '', value.strip())
    return re.sub(r'\s+', ' ', value).strip()
