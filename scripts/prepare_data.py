import json
import os
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TELUGU_SRC = Path(os.environ.get('TELUGU_SRC', '/tmp/free-telugu'))
ENGLISH_SRC = Path(os.environ.get('ENGLISH_SRC', '/tmp/kjv-src'))
OUT = ROOT / 'public' / 'data'

CANONICAL_BOOKS = [
    'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth',
    '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah',
    'Esther', 'Job', 'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Songs', 'Isaiah', 'Jeremiah',
    'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum',
    'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts',
    'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians',
    '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
    '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation'
]

ALIASES = {
    'Genesis': ['gen', 'ge'], 'Exodus': ['exod', 'exo', 'ex'], 'Leviticus': ['lev'],
    'Numbers': ['num', 'nu'], 'Deuteronomy': ['deut', 'deu'], 'Joshua': ['josh', 'jos'],
    'Judges': ['judg', 'jdg'], 'Ruth': ['ru'], '1 Samuel': ['1sam', '1 sam', '1sa'],
    '2 Samuel': ['2sam', '2 sam', '2sa'], '1 Kings': ['1kgs', '1 kings', '1ki'],
    '2 Kings': ['2kgs', '2 kings', '2ki'], '1 Chronicles': ['1chr', '1 chronicles'],
    '2 Chronicles': ['2chr', '2 chronicles'], 'Ezra': ['ezr'], 'Nehemiah': ['neh'],
    'Esther': ['est'], 'Job': ['jb'], 'Psalms': ['psalm', 'psalms', 'psa', 'ps'],
    'Proverbs': ['prov', 'pro', 'pr'], 'Ecclesiastes': ['eccl', 'ecc'],
    'Song of Songs': ['song of solomon', 'song', 'sos', 'canticles'], 'Isaiah': ['isa'],
    'Jeremiah': ['jer'], 'Lamentations': ['lam'], 'Ezekiel': ['ezek', 'eze'], 'Daniel': ['dan'],
    'Hosea': ['hos'], 'Joel': ['jl'], 'Amos': ['amo'], 'Obadiah': ['obad', 'oba'],
    'Jonah': ['jon'], 'Micah': ['mic'], 'Nahum': ['nah'], 'Habakkuk': ['hab'],
    'Zephaniah': ['zeph', 'zep'], 'Haggai': ['hag'], 'Zechariah': ['zech', 'zec'],
    'Malachi': ['mal'], 'Matthew': ['matt', 'mat', 'mt'], 'Mark': ['mrk', 'mk'],
    'Luke': ['lk'], 'John': ['jhn', 'jn'], 'Acts': ['act'], 'Romans': ['rom'],
    '1 Corinthians': ['1cor', '1 corinthians', '1co'], '2 Corinthians': ['2cor', '2 corinthians', '2co'],
    'Galatians': ['gal'], 'Ephesians': ['eph'], 'Philippians': ['phil', 'php'],
    'Colossians': ['col'], '1 Thessalonians': ['1thess', '1 thessalonians', '1th'],
    '2 Thessalonians': ['2thess', '2 thessalonians', '2th'], '1 Timothy': ['1tim', '1 timothy', '1ti'],
    '2 Timothy': ['2tim', '2 timothy', '2ti'], 'Titus': ['tit'], 'Philemon': ['phlm', 'phm'],
    'Hebrews': ['heb'], 'James': ['jas'], '1 Peter': ['1pet', '1 peter', '1pe'],
    '2 Peter': ['2pet', '2 peter', '2pe'], '1 John': ['1jn', '1john', '1 john'],
    '2 John': ['2jn', '2john', '2 john'], '3 John': ['3jn', '3john', '3 john'],
    'Jude': ['jud'], 'Revelation': ['rev', 'apocalypse']
}

TRADITIONAL_TELUGU_NAMES = {'Genesis': 'ఆదికాండము',
 'Exodus': 'నిర్గమకాండము',
 'Leviticus': 'లేవీయకాండము',
 'Numbers': 'సంఖ్యాకాండము',
 'Deuteronomy': 'ద్వితీయోపదేశకాండమ',
 'Joshua': 'యెహొషువ',
 'Judges': 'న్యాయాధిపతులు',
 'Ruth': 'రూతు',
 '1 Samuel': 'సమూయేలు మొదటి గ్రంథము',
 '2 Samuel': 'సమూయేలు రెండవ గ్రంథము',
 '1 Kings': 'రాజులు మొదటి గ్రంథము',
 '2 Kings': 'రాజులు రెండవ గ్రంథము',
 '1 Chronicles': 'దినవృత్తాంతములు మొదటి గ్రంథము',
 '2 Chronicles': 'దినవృత్తాంతములు రెండవ గ్రంథము',
 'Ezra': 'ఎజ్రా',
 'Nehemiah': 'నెహెమ్యా',
 'Esther': 'ఎస్తేరు',
 'Job': 'యోబు గ్రంథము',
 'Psalms': 'కీర్తనల గ్రంథము',
 'Proverbs': 'సామెతలు',
 'Ecclesiastes': 'ప్రసంగి',
 'Song of Songs': 'పరమగీతము',
 'Isaiah': 'యెషయా గ్రంథము',
 'Jeremiah': 'యిర్మీయా',
 'Lamentations': 'విలాపవాక్యములు',
 'Ezekiel': 'యెహెజ్కేలు',
 'Daniel': 'దానియేలు',
 'Hosea': 'హొషేయ',
 'Joel': 'యోవేలు',
 'Amos': 'ఆమోసు',
 'Obadiah': 'ఓబద్యా',
 'Jonah': 'యోనా',
 'Micah': 'మీకా',
 'Nahum': 'నహూము',
 'Habakkuk': 'హబక్కూకు',
 'Zephaniah': 'జెఫన్యా',
 'Haggai': 'హగ్గయి',
 'Zechariah': 'జెకర్యా',
 'Malachi': 'మలాకీ',
 'Matthew': 'మత్తయి సువార్త',
 'Mark': 'మార్కు సువార్త',
 'Luke': 'లూకా సువార్త',
 'John': 'యోహాను సువార్త',
 'Acts': 'అపొస్తలుల కార్యములు',
 'Romans': 'రోమీయులకు',
 '1 Corinthians': '1 కొరింథీయులకు',
 '2 Corinthians': '2 కొరింథీయులకు',
 'Galatians': 'గలతీయులకు',
 'Ephesians': 'ఎఫెసీయులకు',
 'Philippians': 'ఫిలిప్పీయులకు',
 'Colossians': 'కొలొస్సయులకు',
 '1 Thessalonians': '1 థెస్సలొనీకయులకు',
 '2 Thessalonians': '2 థెస్సలొనీకయులకు',
 '1 Timothy': '1 తిమోతికి',
 '2 Timothy': '2 తిమోతికి',
 'Titus': 'తీతుకు',
 'Philemon': 'ఫిలేమోనుకు',
 'Hebrews': 'హెబ్రీయులకు',
 'James': 'యాకోబు',
 '1 Peter': '1 పేతురు',
 '2 Peter': '2 పేతురు',
 '1 John': '1 యోహాను',
 '2 John': '2 యోహాను',
 '3 John': '3 యోహాను',
 'Jude': 'యూదా',
 'Revelation': 'ప్రకటన గ్రంథము'}

CONTENT_MARKERS = {'p', 'q', 'q1', 'q2', 'q3', 'm', 'd', 'pi', 'b', 'nb'}


def norm(s):
    return re.sub(r'[^a-z0-9\u0c00-\u0c7f]+', '', s.lower())


def read_json(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def clean_inline(text):
    text = re.sub(r'\\\+?\w+\*?\s*', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()


def strip_notes(raw):
    for marker in ('f', 'fe', 'x'):
        raw = re.sub(r'\\' + marker + r'\s+\+.*?\\' + marker + r'\*', ' ', raw, flags=re.S)
    return raw


def parse_usfm(path):
    raw = strip_notes(path.read_text(encoding='utf-8'))
    chapters = {}
    chapter = 0
    current_unit = None
    telugu_title = None
    for original in raw.splitlines():
        line = original.strip()
        if not line:
            continue
        title = re.match(r'^\\toc1\s+(.+)$', line)
        if title and not telugu_title:
            telugu_title = re.sub(r'\s+', ' ', title.group(1)).strip()
            continue
        chapter_match = re.match(r'^\\c\s+(\d+)', line)
        if chapter_match:
            chapter = int(chapter_match.group(1))
            chapters.setdefault(chapter, [])
            current_unit = None
            continue
        verse_match = re.match(r'^\\v\s+(\d+)(?:-(\d+))?\s*(.*)$', line)
        if verse_match and chapter:
            start = int(verse_match.group(1))
            end = int(verse_match.group(2) or start)
            unit = [start, end, clean_inline(verse_match.group(3))]
            chapters.setdefault(chapter, []).append(unit)
            current_unit = unit
            continue
        marker_match = re.match(r'^\\([a-z0-9]+)\s*(.*)$', line)
        if current_unit is not None and marker_match and marker_match.group(1) in CONTENT_MARKERS:
            continuation = clean_inline(marker_match.group(2))
            if continuation:
                current_unit[2] = (current_unit[2] + ' ' + continuation).strip()
    return telugu_title, chapters


def normalize_special_versification(book_name, chapters):
    if book_name == '3 John':
        units = chapters.get(1, [])
        by_start = {unit[0]: unit for unit in units}
        if 14 in by_start and 15 in by_start:
            by_start[14][1] = 15
            by_start[14][2] = (by_start[14][2] + ' ' + by_start[15][2]).strip()
            chapters[1] = [unit for unit in units if unit[0] != 15]
    elif book_name == 'Revelation':
        ch12 = chapters.get(12, [])
        ch13 = chapters.get(13, [])
        extra = next((unit for unit in ch12 if unit[0] == 18), None)
        first = next((unit for unit in ch13 if unit[0] == 1), None)
        if extra and first:
            first[2] = (extra[2] + ' ' + first[2]).strip()
            chapters[12] = [unit for unit in ch12 if unit[0] != 18]
    return chapters


def english_file_name(book_name):
    return 'SongofSolomon.json' if book_name == 'Song of Songs' else book_name.replace(' ', '') + '.json'


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True, exist_ok=True)

    usfm_files = sorted((TELUGU_SRC / 'usfm').glob('*.usfm'))
    if len(usfm_files) != 66:
        raise RuntimeError(f'Expected 66 Telugu USFM files, found {len(usfm_files)}')

    books_meta = []
    total_units = 0
    for index, (book_name, usfm_path) in enumerate(zip(CANONICAL_BOOKS, usfm_files), 1):
        telugu_title, telugu_chapters = parse_usfm(usfm_path)
        telugu_chapters = normalize_special_versification(book_name, telugu_chapters)
        english = read_json(ENGLISH_SRC / english_file_name(book_name))
        if len(telugu_chapters) != len(english['chapters']):
            raise RuntimeError(f'{book_name}: chapter count mismatch')

        chapters = []
        chapter_meta = []
        canonical_counts = []
        for chapter_number, english_chapter in enumerate(english['chapters'], 1):
            telugu_units = telugu_chapters.get(chapter_number, [])
            english_verses = {int(row['verse']): row['text'] for row in english_chapter['verses']}
            rows = []
            ranges = []
            for start, end, telugu_text in telugu_units:
                english_end = min(end, max(english_verses))
                english_parts = []
                for verse_number in range(start, english_end + 1):
                    text = english_verses.get(verse_number)
                    if text:
                        english_parts.append(text)
                english_text = ' '.join(english_parts).strip()
                if not english_text:
                    english_text = '—'
                if not telugu_text:
                    telugu_text = '—'
                rows.append([start, end, english_text, telugu_text])
                ranges.append([start, end])
            if len(rows) != len(telugu_units):
                raise RuntimeError(f'{book_name} {chapter_number}: unit assembly failed')
            chapters.append(rows)
            chapter_meta.append(ranges)
            canonical_counts.append(max((end for _, end, *_ in rows), default=0))
            total_units += len(rows)

        payload = {
            'id': index,
            'english': book_name,
            'telugu': telugu_title or book_name,
            'testament': 'old' if index <= 39 else 'new',
            'chapters': chapters,
        }
        with open(OUT / f'book-{index}.json', 'w', encoding='utf-8') as f:
            json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))

        names = [book_name, telugu_title or book_name, TRADITIONAL_TELUGU_NAMES.get(book_name, )] + ALIASES.get(book_name, [])
        names = [name for name in names if name]
        books_meta.append({
            'id': index,
            'english': book_name,
            'telugu': telugu_title or book_name,
            'testament': 'old' if index <= 39 else 'new',
            'chapterCount': len(chapters),
            'verseCounts': canonical_counts,
            'unitRanges': chapter_meta,
            'aliases': names,
            'normalized': [norm(x) for x in names],
        })

    with open(OUT / 'books.json', 'w', encoding='utf-8') as f:
        json.dump({'books': books_meta}, f, ensure_ascii=False, separators=(',', ':'))

    license_source = TELUGU_SRC / 'LICENSE.md'
    if license_source.exists():
        shutil.copyfile(license_source, OUT / 'telugu-license.txt')
    english_license = ENGLISH_SRC / 'LICENSE'
    if english_license.exists():
        shutil.copyfile(english_license, OUT / 'english-license.txt')

    print(f'Wrote {len(books_meta)} books and {total_units} verse units to {OUT}')


if __name__ == '__main__':
    main()
